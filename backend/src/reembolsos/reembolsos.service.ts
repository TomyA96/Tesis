import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { OrigenReembolso, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AprobarReembolsosDto, BuscarTicketsDto, RechazarReembolsoDto, RegistrarReembolsoDto, SolicitarDevolucionDto } from './dtos/reembolsos.dto';
import { esClaveDeOrden } from '../compras/utils/clave-orden';
import { JORNADAS_CON_DEVOLUCION, MOTIVO_NO_DEVOLVIBLE } from './utils/devoluciones';
import { plata, registrarAuditoria } from '../auditorias/registrar';
import { compradorDeLaCompra } from '../compras/utils/comprador';
import { bloquearEventoCompartido } from '../utils/bloqueo';

// «General #12, General #13, VIP #3» (hasta 30, para que el detalle no sea interminable)
const listaDeTickets = (tickets: { numero: string; entrada: { descripcion: string } }[]) =>
    tickets.slice(0, 30).map((t) => `${t.entrada.descripcion} #${t.numero}`).join(', ') +
    (tickets.length > 30 ? ` y ${tickets.length - 30} más` : '');

const sumaDe = (montos: { toString(): string }[]) => montos.reduce<number>((suma, m) => suma + Number(m.toString()), 0);

// Lo que se muestra de cada ticket: su lote y jornada, por dónde se vendió y quién lo compró (si fue online)
const DATOS_TICKET = {
    id: true,
    numero: true,
    precio: true,
    estado: true,
    idVentaPuerta: true,
    entrada: {
        select: {
            id: true,
            descripcion: true,
            esBoleteria: true,
            jornada: { select: { id: true, nombre: true, fechaHoraInicio: true, estado: true, evento: { select: { nombre: true } } } },
        },
    },
    puntoVenta: { select: { nombre: true } },
    orden: { select: { id: true, emailComprador: true, cliente: { select: { nombre: true, dni: true, email: true, telefono: true } } } },
} satisfies Prisma.TicketEventoSelect;

// En las pantallas de devoluciones, cada ticket online se muestra con el email de su compra
const conEmailDeLaCompra = <T extends { orden: Prisma.TicketEventoGetPayload<{ select: typeof DATOS_TICKET }>['orden'] }>(ticket: T) => ({
    ...ticket,
    orden: ticket.orden && { id: ticket.orden.id, cliente: compradorDeLaCompra(ticket.orden) },
});

type TicketConDatos = Prisma.TicketEventoGetPayload<{ select: typeof DATOS_TICKET & { reembolso: { select: { estado: true } } } }>;

/*
    Devoluciones de tickets. Solo de jornadas suspendidas o canceladas, solo
    tickets vendidos que no entraron, y por el precio del ticket.

    Las solicitudes nacen de dos formas: solas, al cancelar una jornada (las
    ventas online, ver generarDevolucionesPorCancelacion), o cargadas por el
    encargado cuando la persona presenta su ticket. El encargado las aprueba
    (el ticket pasa a Reembolsado: no sirve para entrar y deja de contar en
    la recaudación) o las rechaza (salvo las de compras online de jornadas
    canceladas: esas corresponden siempre). La plata se devuelve por fuera
    del sistema; acá queda cómo.
*/
@Injectable()
export class ReembolsosService {
    constructor(private prisma: PrismaService) {}

    // ── Lo que hace el comprador desde el link del mail (sin iniciar sesión) ──

    // La clave del link es la misma que la de "ver mi compra": sin ella, el número de orden solo no alcanza
    private validarClave(idOrden: number, clave: string) {
        if (!clave || !esClaveDeOrden(idOrden, clave)) {
            throw new NotFoundException('No encontramos esa compra');
        }
    }

    /*
        Las entradas de una compra online y, de cada una, si se puede pedir la
        devolución o por qué no (con las mismas reglas que en el panel: jornada
        suspendida o cancelada, vendida sin usar, no gratuita, sin solicitud).
    */
    async deCompra(idOrden: number, clave: string) {
        this.validarClave(idOrden, clave);
        const orden = await this.prisma.ordenCompra.findUnique({
            where: { id: idOrden },
            select: { id: true, estado: true, cliente: { select: { nombre: true } } },
        });
        if (!orden || orden.estado !== 'Aprobada') {
            throw new NotFoundException('No encontramos esa compra');
        }
        const tickets = await this.prisma.ticketEvento.findMany({
            where: { idOrden },
            select: { ...DATOS_TICKET, reembolso: { select: { estado: true } } },
            orderBy: [{ idEntrada: 'asc' }, { id: 'asc' }],
        });
        return {
            orden: { id: orden.id, cliente: orden.cliente?.nombre ?? null },
            tickets: tickets.map((t) => ({
                id: t.id,
                numero: t.numero,
                precio: t.precio,
                lote: t.entrada.descripcion,
                evento: t.entrada.jornada.evento.nombre,
                jornada: { nombre: t.entrada.jornada.nombre, fechaHoraInicio: t.entrada.jornada.fechaHoraInicio, estado: t.entrada.jornada.estado },
                // El estado de su solicitud, si tiene una (Pendiente, Procesado o Rechazado)
                solicitud: t.reembolso?.estado ?? null,
                ...this.evaluar(t),
            })),
        };
    }

    // El comprador pide la devolución de las entradas que eligió: quedan Pendientes para que el encargado las apruebe
    async solicitarOnline(idOrden: number, dto: SolicitarDevolucionDto) {
        this.validarClave(idOrden, dto.clave);
        return this.prisma.$transaction(async (tx) => {
            const tickets = await tx.ticketEvento.findMany({
                where: { id: { in: dto.idsTickets }, idOrden },
                select: { ...DATOS_TICKET, reembolso: { select: { estado: true } } },
            });
            if (tickets.length !== dto.idsTickets.length) {
                throw new NotFoundException('Alguna de las entradas no es de esta compra');
            }
            const problemas = tickets
                .map((t) => ({ t, ...this.evaluar(t) }))
                .filter((r) => !r.devolvible)
                .map((r) => `${r.t.entrada.descripcion} #${r.t.numero}: ${r.motivoNoDevolvible}`);
            if (problemas.length > 0) {
                throw new ConflictException(`No se pidió ninguna devolución. ${problemas.join('. ')}`);
            }
            const { nuevas, reabiertas } = await this.crearOReabrir(tx, tickets, {
                origen: 'Online',
                idUsuarioRegistro: null,
                motivo: dto.motivo || 'Pedida por el comprador desde el aviso por mail',
            });
            return { solicitadas: nuevas + reabiertas, monto: sumaDe(tickets.map((t) => t.precio)) };
        });
    }

    // ── Panel (encargado con reembolsos.aprobar) ──

    /*
        Lo que falta devolver, por evento, para avisarlo sin tener que entrar a
        cada uno: las solicitudes Pendientes, en eventos de cualquier estado
        (uno cancelado o finalizado puede seguir debiendo). Pidiendo un evento
        suma sus vendidos sin solicitud: no son una deuda todavía (se cargan si
        la persona se presenta), así que solos no ponen a un evento en la lista
        general.
    */
    async pendientes(idEvento?: number) {
        const [solicitudes, sinSolicitud] = await Promise.all([
            this.prisma.reembolso.findMany({
                where: { estado: 'Pendiente', ticket: { entrada: { jornada: { idEvento } } } },
                select: {
                    monto: true,
                    ticket: { select: { entrada: { select: { jornada: { select: { evento: { select: { id: true, nombre: true } } } } } } } },
                },
            }),
            idEvento === undefined
                ? 0
                : this.prisma.ticketEvento.count({
                      where: { entrada: { jornada: { idEvento, estado: { in: JORNADAS_CON_DEVOLUCION } } }, estado: 'Vendido', reembolso: null, precio: { gt: 0 } },
                  }),
        ]);

        const eventos = new Map<number, { id: number; nombre: string; solicitudes: number; monto: Prisma.Decimal }>();
        for (const s of solicitudes) {
            const { id, nombre } = s.ticket.entrada.jornada.evento;
            const evento = eventos.get(id) ?? { id, nombre, solicitudes: 0, monto: new Prisma.Decimal(0) };
            eventos.set(id, { ...evento, solicitudes: evento.solicitudes + 1, monto: evento.monto.plus(s.monto) });
        }
        return { eventos: [...eventos.values()], sinSolicitud };
    }

    /*
        La pantalla de un evento: sus jornadas suspendidas o canceladas (con
        cuánto queda por devolver en cada una) y todas sus solicitudes, las
        pendientes primero.
    */
    async deEvento(idEvento: number) {
        const evento = await this.prisma.evento.findUnique({ where: { id: idEvento }, select: { id: true, nombre: true } });
        if (!evento) throw new NotFoundException('No existe el evento');

        const [jornadas, solicitudes, sinSolicitud] = await Promise.all([
            this.prisma.jornada.findMany({
                where: { idEvento, estado: { in: JORNADAS_CON_DEVOLUCION } },
                orderBy: { fechaHoraInicio: 'asc' },
                select: {
                    id: true,
                    nombre: true,
                    fechaHoraInicio: true,
                    estado: true,
                    // Para buscar un ticket de papel por lote y número
                    entradas: { select: { id: true, descripcion: true, esFisica: true }, orderBy: { id: 'asc' } },
                },
            }),
            this.prisma.reembolso.findMany({
                where: { ticket: { entrada: { jornada: { idEvento } } } },
                include: {
                    ticket: { select: DATOS_TICKET },
                    usuario: { select: { nombre: true } },
                    usuarioRegistro: { select: { nombre: true } },
                },
                orderBy: { id: 'desc' },
            }),
            // Vendidos sin entrar y sin solicitud: lo que todavía podría pedir devolución (los gratuitos no: no hay nada que devolver)
            this.prisma.ticketEvento.groupBy({
                by: ['idEntrada'],
                where: { entrada: { jornada: { idEvento, estado: { in: JORNADAS_CON_DEVOLUCION } } }, estado: 'Vendido', reembolso: null, precio: { gt: 0 } },
                _count: true,
            }),
        ]);

        const resumen = jornadas.map((j) => {
            const deLaJornada = solicitudes.filter((s) => s.ticket.entrada.jornada.id === j.id);
            const idsLotes = new Set(j.entradas.map((e) => e.id));
            const contar = (estado: string) => deLaJornada.filter((s) => s.estado === estado).length;
            return {
                ...j,
                sinSolicitud: sinSolicitud.filter((g) => idsLotes.has(g.idEntrada)).reduce((suma, g) => suma + g._count, 0),
                pendientes: contar('Pendiente'),
                aprobadas: contar('Procesado'),
                rechazadas: contar('Rechazado'),
                montoPendiente: deLaJornada.filter((s) => s.estado === 'Pendiente').reduce((suma, s) => suma.plus(s.monto), new Prisma.Decimal(0)),
            };
        });

        // Las pendientes arriba: es lo que hay que resolver
        solicitudes.sort((a, b) => Number(b.estado === 'Pendiente') - Number(a.estado === 'Pendiente') || b.id - a.id);
        // Todos los lotes del evento: una excepción puede ser de cualquier jornada, y se busca por lote y número
        const lotes = await this.prisma.entrada.findMany({
            where: { jornada: { idEvento } },
            select: { id: true, descripcion: true, jornada: { select: { nombre: true, fechaHoraInicio: true } } },
            orderBy: [{ jornada: { fechaHoraInicio: 'asc' } }, { id: 'asc' }],
        });
        return { evento, jornadas: resumen, lotes, solicitudes: solicitudes.map((s) => ({ ...s, ticket: conEmailDeLaCompra(s.ticket) })) };
    }

    /*
        Busca los tickets de quien pide la devolución y dice de cada uno si
        se puede devolver o por qué no. Se usa una sola forma de búsqueda por
        vez.
    */
    async buscar(dto: BuscarTicketsDto) {
        const formas = [dto.codigoQR, dto.idEntrada !== undefined || dto.numero !== undefined ? 'lote' : undefined, dto.idOrden, dto.dni].filter(
            (f) => f !== undefined,
        );
        if (formas.length !== 1) {
            throw new BadRequestException('Buscá de una sola forma: por código QR, por lote y número, por N° de orden o por DNI');
        }
        if ((dto.idEntrada === undefined) !== (dto.numero === undefined)) {
            throw new BadRequestException('Para buscar por número hace falta el lote y el número');
        }

        const delEvento: Prisma.TicketEventoWhereInput = { entrada: { jornada: { idEvento: dto.idEvento } } };
        const filtro: Prisma.TicketEventoWhereInput = dto.codigoQR
            ? { codigoQR: dto.codigoQR }
            : dto.idEntrada !== undefined
              ? { idEntrada: dto.idEntrada, numero: dto.numero }
              : dto.idOrden !== undefined
                ? { idOrden: dto.idOrden }
                : { orden: { cliente: { dni: dto.dni } } };

        const tickets = await this.prisma.ticketEvento.findMany({
            where: { AND: [delEvento, filtro] },
            select: { ...DATOS_TICKET, reembolso: { select: { estado: true } } },
            orderBy: [{ idEntrada: 'asc' }, { id: 'asc' }],
            take: 50,
        });
        return tickets.map((t) => ({ ...conEmailDeLaCompra(t), ...this.evaluar(t, { conExcepcion: true }) }));
    }

    /*
        Si un ticket se puede devolver ahora, o el motivo por el que no. Uno
        con la solicitud rechazada se puede volver a pedir (por si se rechazó
        por error): la solicitud se reabre (ver crearOReabrir).

        Lo normal es devolver solo de jornadas suspendidas o canceladas. Desde
        el panel (conExcepcion) se puede además devolver de las otras, como
        excepción: una compra duplicada, alguien que no puede ir a la fecha
        nueva... Lo decide quien aprueba reembolsos. El comprador, desde la
        página pública, no puede.
    */
    evaluar(t: TicketConDatos, { conExcepcion = false } = {}) {
        const sinDevolucion = !JORNADAS_CON_DEVOLUCION.includes(t.entrada.jornada.estado);
        let motivo: string | null = null;
        if (t.reembolso && t.reembolso.estado !== 'Rechazado') {
            motivo = `Ya tiene una solicitud (${t.reembolso.estado === 'Procesado' ? 'aprobada' : t.reembolso.estado.toLowerCase()})`;
        } else if (sinDevolucion && !conExcepcion) {
            motivo = 'Solo se devuelven tickets de jornadas suspendidas o canceladas';
        } else if (t.estado !== 'Vendido') {
            motivo = MOTIVO_NO_DEVOLVIBLE[t.estado] ?? 'No se puede devolver';
        } else if (t.precio.isZero()) {
            motivo = 'Es una entrada gratuita: no hay nada que devolver';
        }
        const devolvible = motivo === null;
        return { devolvible, motivoNoDevolvible: motivo, esExcepcion: devolvible && sinDevolucion };
    }

    // Carga la solicitud de los tickets elegidos: todos tienen que poder devolverse, si no no se carga ninguno
    async registrar(dto: RegistrarReembolsoDto, idUsuario: number) {
        return this.prisma.$transaction(async (tx) => {
            const tickets = await tx.ticketEvento.findMany({
                where: { id: { in: dto.idsTickets }, entrada: { jornada: { idEvento: dto.idEvento } } },
                select: { ...DATOS_TICKET, reembolso: { select: { estado: true } } },
            });
            if (tickets.length !== dto.idsTickets.length) {
                throw new NotFoundException('Algún ticket no existe o no es de este evento');
            }
            const problemas = tickets
                .map((t) => ({ t, ...this.evaluar(t, { conExcepcion: true }) }))
                .filter((r) => !r.devolvible)
                .map((r) => `${r.t.entrada.descripcion} #${r.t.numero}: ${r.motivoNoDevolvible}`);
            if (problemas.length > 0) {
                throw new ConflictException(`No se cargó ninguna solicitud. ${problemas.join('. ')}`);
            }

            // El origen lo pone el sistema según cómo está la jornada de cada ticket
            const excepciones = tickets.filter((t) => this.evaluar(t, { conExcepcion: true }).esExcepcion);
            let nuevas = 0;
            let reabiertas = 0;
            for (const [origen, grupo] of [
                ['Presencial', tickets.filter((t) => !excepciones.includes(t))],
                ['Excepcion', excepciones],
            ] as const) {
                if (grupo.length === 0) continue;
                const cargadas = await this.crearOReabrir(tx, grupo, { origen, idUsuarioRegistro: idUsuario, motivo: dto.motivo });
                nuevas += cargadas.nuevas;
                reabiertas += cargadas.reabiertas;
            }
            const evento = await tx.evento.findUnique({ where: { id: dto.idEvento }, select: { nombre: true } });
            await registrarAuditoria(tx, {
                codigo: 'reembolsos.registrar',
                descripcion: `Cargó ${tickets.length} solicitud(es) de devolución en el evento "${evento?.nombre}" por ${plata(sumaDe(tickets.map((t) => t.precio)))}` +
                    (reabiertas > 0 ? ` (${reabiertas} reabierta(s) después de un rechazo)` : '') +
                    (excepciones.length > 0 ? `. ${excepciones.length} por excepción (jornada sin suspender ni cancelar)` : '') +
                    `: ${listaDeTickets(tickets)}. Motivo: ${dto.motivo}`,
                tabla: 'Reembolsos',
            });
            return { registradas: nuevas + reabiertas };
        });
    }

    /*
        Deja Pendiente la solicitud de cada ticket: crea las que no existen y
        reabre las rechazadas (un ticket tiene una sola solicitud, así que la
        rechazada vuelve a empezar con el motivo nuevo; el rechazo anterior
        queda en la auditoría). Los tickets ya se evaluaron como devolvibles.

        Las dos operaciones repiten la condición en el where (que no exista /
        que siga Rechazada): si otro la cargó mientras tanto, la cuenta no
        cierra y se deshace todo.
    */
    async crearOReabrir(
        tx: Prisma.TransactionClient,
        tickets: { id: number; precio: Prisma.Decimal; reembolso: { estado: string } | null }[],
        datos: { origen: OrigenReembolso; idUsuarioRegistro: number | null; motivo: string },
    ) {
        const nuevos = tickets.filter((t) => !t.reembolso);
        const rechazados = tickets.filter((t) => t.reembolso?.estado === 'Rechazado');

        const { count: nuevas } = await tx.reembolso.createMany({
            data: nuevos.map((t) => ({ idTicket: t.id, ...datos, monto: t.precio, estado: 'Pendiente' as const })),
            skipDuplicates: true,
        });
        let reabiertas = 0;
        for (const t of rechazados) {
            const { count } = await tx.reembolso.updateMany({
                where: { idTicket: t.id, estado: 'Rechazado' },
                data: {
                    ...datos,
                    monto: t.precio,
                    estado: 'Pendiente',
                    fechaHora: new Date(),
                    // Lo de la resolución anterior se limpia: vuelve a estar sin resolver
                    idUsuario: null,
                    fechaResolucion: null,
                    medioDevolucion: null,
                    comentario: null,
                },
            });
            reabiertas += count;
        }
        if (nuevas !== nuevos.length || reabiertas !== rechazados.length) {
            throw new ConflictException('Algún ticket ya tenía una solicitud. Recargá la pantalla y probá de nuevo');
        }
        return { nuevas, reabiertas };
    }

    /*
        Aprueba las solicitudes elegidas con el medio por el que se devuelve
        la plata. Sus tickets pasan a Reembolsado. Si alguno se usó para
        entrar mientras la solicitud esperaba (la jornada se reprogramó y la
        persona fue), esa solicitud se rechaza sola: no corresponde devolver.
    */
    async aprobar(dto: AprobarReembolsosDto, idUsuario: number) {
        return this.prisma.$transaction(async (tx) => {
            const solicitudes = await tx.reembolso.findMany({
                where: { id: { in: dto.ids }, ticket: { entrada: { jornada: { idEvento: dto.idEvento } } } },
                include: { ticket: { select: { id: true, estado: true, numero: true, entrada: { select: { descripcion: true } } } } },
            });
            if (solicitudes.length !== dto.ids.length) {
                throw new NotFoundException('Alguna solicitud no existe o no es de este evento');
            }
            if (solicitudes.some((s) => s.estado !== 'Pendiente')) {
                throw new ConflictException('Alguna de las solicitudes ya se resolvió. Recargá la pantalla y probá de nuevo');
            }

            const ahora = new Date();
            const vendidas = solicitudes.filter((s) => s.ticket.estado === 'Vendido');
            const yaUsadas = solicitudes.filter((s) => s.ticket.estado !== 'Vendido');

            // La condición sobre el estado es el candado: si el ticket cambió entre la lectura y acá, no cierra la cuenta
            const { count } = await tx.ticketEvento.updateMany({
                where: { id: { in: vendidas.map((s) => s.ticket.id) }, estado: 'Vendido' },
                data: { estado: 'Reembolsado' },
            });
            if (count !== vendidas.length) {
                throw new ConflictException('Algún ticket cambió mientras tanto. Recargá la pantalla y probá de nuevo');
            }
            await tx.reembolso.updateMany({
                where: { id: { in: vendidas.map((s) => s.id) }, estado: 'Pendiente' },
                data: { estado: 'Procesado', idUsuario, fechaResolucion: ahora, medioDevolucion: dto.medioDevolucion },
            });
            if (yaUsadas.length > 0) {
                await tx.reembolso.updateMany({
                    where: { id: { in: yaUsadas.map((s) => s.id) }, estado: 'Pendiente' },
                    data: {
                        estado: 'Rechazado',
                        idUsuario,
                        fechaResolucion: ahora,
                        comentario: 'El ticket ya no estaba vendido sin usar (por ejemplo, se usó para entrar): no corresponde la devolución',
                    },
                });
            }
            const evento = await tx.evento.findUnique({ where: { id: dto.idEvento }, select: { nombre: true } });
            await registrarAuditoria(tx, {
                codigo: 'reembolsos.aprobar',
                descripcion: `Aprobó ${vendidas.length} devolución(es) en el evento "${evento?.nombre}" por ${plata(sumaDe(vendidas.map((s) => s.monto)))} ` +
                    `(medio: ${dto.medioDevolucion})` + (vendidas.length ? `: ${listaDeTickets(vendidas.map((s) => s.ticket))}` : '') +
                    (yaUsadas.length ? `. Se rechazaron solas ${yaUsadas.length} porque el ticket ya se había usado: ${listaDeTickets(yaUsadas.map((s) => s.ticket))}` : ''),
                tabla: 'Reembolsos',
                idRegistro: dto.ids.length === 1 ? dto.ids[0] : undefined,
            });
            return { aprobadas: vendidas.length, rechazadas: yaUsadas.length };
        });
    }

    /*
        Una compra online de una jornada cancelada no se puede rechazar: no se
        va a hacer y se sabe quién pagó. Las de puerta y locales sí, porque se
        cargan a mano y hay que poder sacar una cargada por error.
    */
    async rechazar(id: number, dto: RechazarReembolsoDto, idUsuario: number) {
        return this.prisma.$transaction(async (tx) => {
            const solicitud = await tx.reembolso.findUnique({
                where: { id },
                select: { ticket: { select: { entrada: { select: { jornada: { select: { id: true, idEvento: true } } } } } } },
            });
            if (!solicitud) throw new NotFoundException('No existe la solicitud');
            const { id: idJornada, idEvento } = solicitud.ticket.entrada.jornada;
            // Que la jornada no se cancele entre la revisión y el rechazo
            await bloquearEventoCompartido(tx, idEvento);
            const corresponde = await tx.reembolso.count({
                where: { id, estado: 'Pendiente', ticket: { idOrden: { not: null }, entrada: { jornada: { id: idJornada, estado: 'Cancelado' } } } },
            });
            if (corresponde > 0) {
                throw new ConflictException('La jornada está cancelada: la devolución de una entrada comprada online no se puede rechazar');
            }

            const { count } = await tx.reembolso.updateMany({
                where: { id, estado: 'Pendiente' },
                data: { estado: 'Rechazado', idUsuario, fechaResolucion: new Date(), comentario: dto.comentario },
            });
            if (count === 0) {
                throw new ConflictException('La solicitud ya se resolvió');
            }
            const rechazada = await tx.reembolso.findUniqueOrThrow({ where: { id } });
            const ticket = await tx.ticketEvento.findUniqueOrThrow({
                where: { id: rechazada.idTicket },
                select: { numero: true, entrada: { select: { descripcion: true, jornada: { select: { evento: { select: { nombre: true } } } } } } },
            });
            await registrarAuditoria(tx, {
                codigo: 'reembolsos.rechazar',
                descripcion: `Rechazó la devolución de ${listaDeTickets([ticket])} (${plata(rechazada.monto)}) del evento "${ticket.entrada.jornada.evento.nombre}"` +
                    (dto.comentario ? `. Motivo: ${dto.comentario}` : ''),
                tabla: 'Reembolsos',
                idRegistro: id,
            });
            return rechazada;
        });
    }
}
