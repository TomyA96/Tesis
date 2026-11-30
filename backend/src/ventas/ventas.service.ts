import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Canal, ESTADOS_VENDIDOS, FiltrosOrdenesDto, FiltrosTicketsVendidosDto, POR_PAGINA } from './dtos/filtros-ventas.dto';
import { compradorDeLaCompra } from '../compras/utils/comprador';

/*
    Las ventas de un evento, para consultarlas desde el panel. Solo lee:
    las ventas se crean en sus propios flujos (compra online, boletería,
    rendición de un local).

    Dos vistas:
    - tickets: cada ticket vendido, uno por fila (sin acciones);
    - órdenes: cada compra online, con el estado del mail de las entradas
      (desde ahí se reenvían, ver ComprasService.reenviarEntradas).

    Filtran y paginan en la base: un evento grande tiene miles de tickets y
    no conviene mandarlos todos al navegador para filtrar ahí.
*/

// Cómo se reconoce el canal de un ticket: por el registro que lo vendió
const WHERE_CANAL: Record<Canal, Prisma.TicketEventoWhereInput> = {
    Online: { idOrden: { not: null } },
    Puerta: { idVentaPuerta: { not: null } },
    // Los de un lote físico que pasaron por un local (no salen de una orden ni de la boletería)
    Local: { idPuntoVenta: { not: null }, idOrden: null, idVentaPuerta: null },
};

const canalDe = (ticket: { idOrden: number | null; idVentaPuerta: number | null }): Canal => {
    if (ticket.idOrden !== null) return 'Online';
    if (ticket.idVentaPuerta !== null) return 'Puerta';
    return 'Local';
};

// "12" puede ser un número de orden; "abc" no
const comoNumero = (texto: string) => (/^\d{1,9}$/.test(texto) ? Number(texto) : undefined);

// El comprador online se busca por nombre, DNI o email (sin importar mayúsculas)
// Por nombre o DNI. El email se busca en la compra (ver porEmail), que es el que se muestra
const buscarCliente = (texto: string): Prisma.ClienteWhereInput => ({
    OR: [
        { nombre: { contains: texto, mode: 'insensitive' } },
        { dni: { contains: texto } },
    ],
});
const porEmail = (texto: string): Prisma.OrdenCompraWhereInput => ({ emailComprador: { contains: texto, mode: 'insensitive' } });

const paginado = (pagina = 1) => ({ skip: (pagina - 1) * POR_PAGINA, take: POR_PAGINA });

@Injectable()
export class VentasService {
    constructor(private prisma: PrismaService) {}

    // Para armar los filtros de la pantalla: las jornadas y los lotes del evento
    async opcionesDeFiltro(idEvento: number) {
        const evento = await this.prisma.evento.findUnique({
            where: { id: idEvento },
            select: {
                id: true,
                nombre: true,
                jornadas: {
                    orderBy: { fechaHoraInicio: 'asc' },
                    select: {
                        id: true,
                        nombre: true,
                        fechaHoraInicio: true,
                        entradas: { orderBy: { id: 'asc' }, select: { id: true, descripcion: true, esFisica: true } },
                    },
                },
            },
        });
        if (!evento) {
            throw new NotFoundException('Evento no encontrado');
        }
        return {
            evento: { id: evento.id, nombre: evento.nombre },
            jornadas: evento.jornadas.map((j) => ({ id: j.id, nombre: j.nombre, fechaHoraInicio: j.fechaHoraInicio })),
            lotes: evento.jornadas.flatMap((j) => j.entradas.map((e) => ({ ...e, idJornada: j.id }))),
        };
    }

    async ticketsVendidos(filtros: FiltrosTicketsVendidosDto) {
        const { idEvento, idJornada, idEntrada, estado, canal, buscar, pagina } = filtros;

        const condiciones: Prisma.TicketEventoWhereInput[] = [];
        if (canal) condiciones.push(WHERE_CANAL[canal]);
        if (buscar) {
            const numero = comoNumero(buscar);
            condiciones.push({
                OR: [
                    { numero: { contains: buscar } },
                    // El QR es un código largo: solo sirve completo (escaneado o pegado)
                    { codigoQR: buscar },
                    ...(numero !== undefined ? [{ idOrden: numero }] : []),
                    { orden: { cliente: buscarCliente(buscar) } },
                    { orden: porEmail(buscar) },
                ],
            });
        }

        const where: Prisma.TicketEventoWhereInput = {
            estado: estado ?? { in: [...ESTADOS_VENDIDOS] },
            entrada: {
                jornada: { idEvento },
                ...(idJornada !== undefined && { idJornada }),
                ...(idEntrada !== undefined && { id: idEntrada }),
            },
            AND: condiciones,
        };

        const [tickets, resumen] = await Promise.all([
            this.prisma.ticketEvento.findMany({
                where,
                // Las ventas más nuevas primero
                orderBy: [{ fechaHora: 'desc' }, { id: 'desc' }],
                ...paginado(pagina),
                select: {
                    id: true,
                    numero: true,
                    precio: true,
                    estado: true,
                    fechaHora: true,
                    idOrden: true,
                    idVentaPuerta: true,
                    entrada: { select: { id: true, descripcion: true, jornada: { select: { id: true, nombre: true, fechaHoraInicio: true } } } },
                    orden: { select: { emailComprador: true, cliente: { select: { nombre: true, dni: true, email: true } } } },
                    puntoVenta: { select: { nombre: true } },
                    vendedor: { select: { nombre: true } },
                    rendicion: { select: { fechaHora: true } },
                    // El último ingreso (si la jornada se reprogramó, puede haber entrado en las dos fechas)
                    accesos: { select: { fechaHora: true }, orderBy: { fechaHora: 'desc' }, take: 1 },
                },
            }),
            // Con los mismos filtros: cuántos tickets y cuánto suman (no solo los de esta página)
            this.prisma.ticketEvento.aggregate({ where, _count: true, _sum: { precio: true } }),
        ]);

        return {
            items: tickets.map((t) => {
                const canalTicket = canalDe(t);
                return {
                    id: t.id,
                    numero: t.numero,
                    precio: t.precio,
                    estado: t.estado,
                    canal: canalTicket,
                    /*
                        Cuándo se vendió. Online y en puerta, al venderse. De un local se
                        sabe recién en la rendición: si se usó antes de rendirse, no hay fecha.
                    */
                    fechaVenta: canalTicket === 'Local' ? (t.rendicion?.fechaHora ?? null) : t.fechaHora,
                    lote: { id: t.entrada.id, descripcion: t.entrada.descripcion },
                    jornada: t.entrada.jornada,
                    idOrden: t.idOrden,
                    comprador: compradorDeLaCompra(t.orden),
                    puntoVenta: t.puntoVenta?.nombre ?? null,
                    vendedor: t.vendedor?.nombre ?? null,
                    // Un ticket de un local que se usó en la puerta antes de que el local lo rindiera
                    sinRendir: canalTicket === 'Local' && t.rendicion === null,
                    // Solo si está adentro en esta fecha: uno que volvió a ser válido al reprogramar todavía no entró
                    fechaIngreso: t.estado === 'Usado' ? (t.accesos[0]?.fechaHora ?? null) : null,
                };
            }),
            total: resumen._count,
            monto: resumen._sum.precio ?? new Prisma.Decimal(0),
            pagina: pagina ?? 1,
            porPagina: POR_PAGINA,
        };
    }

    async ordenesOnline(filtros: FiltrosOrdenesDto) {
        const { idEvento, estado, mail, buscar, pagina, pago } = filtros;

        // Una orden puede tener entradas de varias jornadas: alcanza con que alguna sea del evento
        const delEvento: Prisma.OrdenCompraWhereInput = { canal: 'Online', detalles: { some: { entrada: { jornada: { idEvento } } } } };
        const SIN_DEVOLVER: Prisma.OrdenCompraWhereInput = { pagoADevolverEn: { not: null }, pagoDevueltoEn: null };
        const where: Prisma.OrdenCompraWhereInput = {
            ...delEvento,
            ...(pago === 'aDevolver' && SIN_DEVOLVER),
            ...(pago === 'devuelto' && { pagoDevueltoEn: { not: null } }),
            ...(estado && { estado }),
            ...(mail === 'si' && { emailEnviadoEn: { not: null } }),
            ...(mail === 'no' && { emailEnviadoEn: null }),
        };
        if (buscar) {
            const numero = comoNumero(buscar);
            where.OR = [...(numero !== undefined ? [{ id: numero }] : []), { cliente: buscarCliente(buscar) }, porEmail(buscar)];
        }

        const [ordenes, total, pagosADevolver] = await Promise.all([
            this.prisma.ordenCompra.findMany({
                where,
                orderBy: { id: 'desc' },
                ...paginado(pagina),
                select: {
                    id: true,
                    fechaHora: true,
                    estado: true,
                    total: true,
                    emailEnviadoEn: true,
                    emailComprador: true,
                    pagoADevolverEn: true,
                    pagoADevolverMotivo: true,
                    pagoDevueltoEn: true,
                    pagoDevueltoMedio: true,
                    cliente: { select: { nombre: true, dni: true, email: true, telefono: true } },
                    detalles: {
                        select: {
                            cantidad: true,
                            subtotal: true,
                            entrada: { select: { descripcion: true, jornada: { select: { nombre: true, fechaHoraInicio: true } } } },
                        },
                    },
                },
            }),
            this.prisma.ordenCompra.count({ where }),
            // De todo el evento, sin importar los filtros: es lo que avisa la pantalla
            this.prisma.ordenCompra.count({ where: { ...delEvento, ...SIN_DEVOLVER } }),
        ]);

        return {
            items: ordenes.map(({ emailComprador, cliente, ...o }) => ({
                ...o,
                cliente: compradorDeLaCompra({ emailComprador, cliente }),
                cantidad: o.detalles.reduce((suma, d) => suma + d.cantidad, 0),
            })),
            total,
            pagosADevolver,
            pagina: pagina ?? 1,
            porPagina: POR_PAGINA,
        };
    }

    /*
        Compras que se cobraron sin dar entradas y todavía no se devolvieron,
        por evento: para avisarlo sin tener que entrar a las órdenes de cada uno.
    */
    async pagosADevolver(idEvento?: number) {
        const ordenes = await this.prisma.ordenCompra.findMany({
            where: {
                canal: 'Online',
                pagoADevolverEn: { not: null },
                pagoDevueltoEn: null,
                ...(idEvento !== undefined && { detalles: { some: { entrada: { jornada: { idEvento } } } } }),
            },
            select: {
                // Una compra es de un solo evento: alcanza con un renglón para saber cuál
                detalles: { take: 1, select: { entrada: { select: { jornada: { select: { evento: { select: { id: true, nombre: true } } } } } } } },
            },
        });

        const eventos = new Map<number, { id: number; nombre: string; pagos: number }>();
        for (const orden of ordenes) {
            const evento = orden.detalles[0]?.entrada.jornada.evento;
            if (evento) eventos.set(evento.id, { ...evento, pagos: (eventos.get(evento.id)?.pagos ?? 0) + 1 });
        }
        return [...eventos.values()];
    }
}
