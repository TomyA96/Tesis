import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { EstadoEvento, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEventoDto } from './dtos/create.evento.dto';
import { UpdateEventoDto } from './dtos/update.evento.dto';
import { ImagenEventoService } from '../imagen-evento/imagen-evento.service';
import { JornadasService } from '../jornadas/jornadas.service';
import { limiteVentaOnline } from '../jornadas/utils/venta-online';
import { anularTicketsSinVender, limiteReservaVencida, ticketsSinRendir } from '../entradas/utils/tickets';
import { generarDevolucionesPorCancelacion } from '../reembolsos/utils/devoluciones';
import { AvisosService } from '../avisos/avisos.service';
import { describirCambios, detalleEdicion, registrarAuditoria } from '../auditorias/registrar';
import { bloquearEvento } from '../utils/bloqueo';
import type { CodigoAccion } from '../auditorias/acciones';

// Cuántos días después de su fecha original se sigue mostrando al público una jornada cancelada
const DIAS_CANCELADA_VISIBLE = 7;

type ConJornadas = { jornadas: { fechaHoraInicio: Date; fechaHoraFin: Date }[] };

@Injectable()
export class EventosService {
    constructor(
        private prisma: PrismaService,
        private imagenEventoService: ImagenEventoService,
        private jornada: JornadasService,
        private avisos: AvisosService,
    ) {}

    /*
        El estado del evento se guarda y lo decide el organizador (publicar,
        finalizar): nunca cambia solo. Lo que sí se calcula son las fechas: el
        inicio es el de la primera jornada y el fin el de la que termina última.
    */
    private resumir<T extends ConJornadas>(evento: T) {
        const inicios = evento.jornadas.map((j) => j.fechaHoraInicio.getTime());
        const fines = evento.jornadas.map((j) => j.fechaHoraFin.getTime());
        return {
            ...evento,
            fechaHoraInicio: new Date(Math.min(...inicios)),
            fechaHoraFin: new Date(Math.max(...fines)),
        };
    }

    // Prisma no puede ordenar eventos por la fecha de su primera jornada, se ordena acá
    private porFechaDeInicio<T extends { fechaHoraInicio: Date }>(eventos: T[]) {
        return eventos.sort((a, b) => a.fechaHoraInicio.getTime() - b.fechaHoraInicio.getTime());
    }

    private jornadasOrdenadas = { orderBy: { fechaHoraInicio: 'asc' } } as const;

    // Las jornadas que el público puede comprar ahora: activas y con la venta online todavía abierta
    private jornadasVendibles() {
        return { estado: 'Activo', fechaHoraInicio: { gt: limiteVentaOnline() } } as const;
    }

    /*
        Jornadas con un aviso para el público: las
        suspendidas (mientras sigan así, aunque su fecha ya haya pasado) y las
        canceladas hasta una semana después de su fecha original, para que
        quien compró se entere en vez de encontrarse con que el evento
        desapareció. Se muestran sin venta.
    */
    private jornadasConAviso(): Prisma.JornadaWhereInput {
        const canceladasDesde = new Date(Date.now() - DIAS_CANCELADA_VISIBLE * 24 * 60 * 60 * 1000);
        return {
            OR: [
                { estado: 'Suspendido' },
                { estado: 'Cancelado', fechaHoraInicio: { gt: canceladasDesde } },
            ],
        };
    }

    // Las que se muestran en el detalle: las activas que todavía no empezaron (aunque ya no se vendan online) y las que tienen aviso
    private jornadasVisiblesAlPublico(): Prisma.JornadaWhereInput {
        return { OR: [{ estado: 'Activo', fechaHoraInicio: { gt: new Date() } }, this.jornadasConAviso()] };
    }

    // Un evento aparece si tiene algo para comprar o algún aviso que dar
    private eventoVisibleAlPublico(): Prisma.EventoWhereInput {
        return { estado: 'Activo', jornadas: { some: { OR: [this.jornadasVendibles(), this.jornadasConAviso()] } } };
    }

    async findAll() {
        const eventos = await this.prisma.evento.findMany({ include: { jornadas: this.jornadasOrdenadas } });
        return this.porFechaDeInicio(eventos.map((e) => this.resumir(e)));
    }

    /*
        Un evento todavía en Borrador no se decidió hacer, así que no tiene
        sentido cargarle movimientos financieros. El resto (incluso Finalizado)
        sí: una factura puede llegar tarde, o un evento cancelado puede haber
        dejado gastos ya comprometidos.
    */
    async findAllPublicados() {
        const eventos = await this.prisma.evento.findMany({
            where: { estado: { not: 'Borrador' } },
            include: { jornadas: this.jornadasOrdenadas }
        });
        return this.porFechaDeInicio(eventos.map((e) => this.resumir(e)));
    }

    /*
        Eventos Activos con al menos una jornada que se pueda comprar, o una
        suspendida o cancelada hace poco (ver jornadasVisiblesAlPublico): el
        público tiene que enterarse de esos cambios aunque no haya nada para
        comprar.
    */
    async findAllActivos() {
        const visibles = this.jornadasVisiblesAlPublico();
        const eventos = await this.prisma.evento.findMany({
            where: this.eventoVisibleAlPublico(),
            include: {
                imagenes: true,
                jornadas: { where: visibles, ...this.jornadasOrdenadas }
            }
        });
        return this.porFechaDeInicio(eventos.map((e) => this.resumir(e)));
    }

    async findOne(id: number, db: Prisma.TransactionClient = this.prisma) {
        const evento = await db.evento.findUnique({
            where: { id },
            include: { jornadas: this.jornadasOrdenadas }
        });
        return evento ? this.resumir(evento) : null;
    }

    /*
        El detalle muestra las jornadas activas que todavía no empezaron y las
        suspendidas o canceladas que el público tiene que ver (ver
        jornadasVisiblesAlPublico). Las que no tienen nada para vender online
        (lotes agotados, la venta online ya cerró, o no están activas) llegan
        con entradas vacías: la pantalla las muestra como "Agotada",
        "Suspendida" o "Cancelada" según su estado.
    */
    async findOneEventoPublico(id: number) {
        const visibles = this.jornadasVisiblesAlPublico();
        const evento = await this.prisma.evento.findFirst({
            where: { id, ...this.eventoVisibleAlPublico() },
            include: {
                imagenes: true,
                jornadas: {
                    where: visibles,
                    ...this.jornadasOrdenadas,
                    include: {
                        entradas: {
                            /*
                                Un lote sin tickets a la venta está agotado y no se ofrece.
                                Una reserva vencida cuenta como libre: al comprar se
                                revisa y se libera si no se pagó.
                            */
                            where: {
                                estado: 'Disponible', habilitada: true, esFisica: false,
                                tickets: { some: { OR: [
                                    { estado: 'Disponible' },
                                    { estado: 'Reservado', orden: { expiraEn: { lte: limiteReservaVencida() } } },
                                ] } },
                            },
                            select: { id: true, descripcion: true, precio: true },
                            orderBy: { precio: 'asc' }
                        },
                        // Si tiene boletería habilitada: sin nada online, se avisa "venta solo en puerta" en vez de "agotada"
                        _count: { select: { entradas: { where: { esBoleteria: true, habilitada: true } } } },
                    }
                }
            }
        });

        if (!evento) {
            throw new NotFoundException('El evento no existe o no esta activo');
        }
        // Con la venta online cerrada (o la jornada suspendida o cancelada) sus lotes no se ofrecen, aunque les queden tickets
        const limite = limiteVentaOnline();
        const sinLugares = await this.jornadasSinLugares(evento.jornadas);
        const jornadas = evento.jornadas.map(({ _count, ...jornada }) => {
            const ventaOnlineAbierta = jornada.estado === 'Activo' && jornada.fechaHoraInicio > limite;
            const ventaEnPuerta = jornada.estado === 'Activo' && _count.entradas > 0;
            const agotada = sinLugares.has(jornada.id);
            return { ...jornada, agotada, ventaOnlineAbierta, ventaEnPuerta, entradas: ventaOnlineAbierta ? jornada.entradas : [] };
        });
        return this.resumir({ ...evento, jornadas });
    }

    /*
        Las jornadas activas en las que lo vendido llena la capacidad: aunque
        tengan boletería, al público se le dice "Agotada". Cuentan los vendidos
        (también los que ya entraron) y las reservas que siguen en plazo. Los
        físicos que están en un local no cuentan hasta que se rinden: antes no
        se sabe si se vendieron.
    */
    private async jornadasSinLugares(jornadas: { id: number; capacidad: number; estado: EstadoEvento }[]) {
        const limite = limiteReservaVencida();
        const llenas = await Promise.all(
            jornadas
                .filter((j) => j.estado === 'Activo')
                .map(async (j) => {
                    const vendidos = await this.prisma.ticketEvento.count({
                        where: {
                            entrada: { idJornada: j.id },
                            OR: [
                                { estado: { in: ['Vendido', 'Usado'] } },
                                { estado: 'Reservado', orden: { expiraEn: { gt: limite } } },
                            ],
                        },
                    });
                    return vendidos >= j.capacidad ? j.id : null;
                }),
        );
        return new Set(llenas.filter((id) => id !== null));
    }

    // Crea el evento y todas sus jornadas en una sola operación: se guarda todo o nada
    createEvento(data: CreateEventoDto) {
        const { jornadas, ...evento } = data;

        // Fin posterior al inicio, inicio futuro y sin superposición entre las jornadas del evento
        this.jornada.validarFechasNuevas(jornadas);

        return this.prisma.$transaction(async (tx) => {
            const creado = await tx.evento.create({
                data: { ...evento, jornadas: { create: jornadas } },
                include: { jornadas: this.jornadasOrdenadas }
            });
            await registrarAuditoria(tx, {
                codigo: 'eventos.crear',
                descripcion: `Creó el evento "${creado.nombre}" con ${creado.jornadas.length} jornada(s)`,
                tabla: 'Eventos',
                idRegistro: creado.id,
            });
            return creado;
        });
    }

    private auditar(tx: Prisma.TransactionClient, codigo: CodigoAccion, idEvento: number, descripcion: string | null) {
        return registrarAuditoria(tx, { codigo, descripcion, tabla: 'Eventos', idRegistro: idEvento });
    }

    async updateEvento(id: number, data: UpdateEventoDto) {
        const evento = await this.findOne(id);
        if (!evento) {
            throw new NotFoundException('No existe el evento que intentas editar');
        }
        // Un evento finalizado es historia: no se puede reescribir lo que ya pasó.
        if (evento.estado === 'Finalizado') {
            throw new ConflictException('No se puede modificar un evento finalizado');
        }

        return this.prisma.$transaction(async (tx) => {
            const actualizado = await tx.evento.update({ where: { id }, data });
            await this.auditar(tx, 'eventos.editar', id, detalleEdicion(
                `el evento "${evento.nombre}"`,
                describirCambios(evento, data, { nombre: 'Nombre', descripcion: 'Descripción' }),
            ));
            return actualizado;
        });
    }

    async removeEvento(id: number) {
        const { eliminado, imagenes } = await this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, id);
            const evento = await this.findOne(id, tx);
            if (!evento) {
                throw new NotFoundException('No existe el evento que intentas eliminar');
            }

            if (evento.jornadas.some((j) => j.estado !== 'Borrador')) {
                throw new ConflictException('No puedes eliminar eventos que tengan jornadas publicadas o finalizadas');
            }

            const movimientos = await tx.movimientoFinanciero.count({ where: { idEvento: id } });
            if (movimientos > 0) {
                throw new ConflictException('No se puede eliminar: el evento tiene movimientos financieros registrados');
            }
            /*
                Si todas las jornadas siguen en Borrador, ninguna estuvo Activa, así
                que ninguna de sus entradas pudo publicarse ni tener tickets o
                ventas reales: son seguras de borrar en cascada junto con el evento.
            */
            const imagenes = await tx.imagenEvento.findMany({ where: { idEvento: id } });
            await tx.imagenEvento.deleteMany({ where: { idEvento: id } });
            await tx.entrada.deleteMany({ where: { jornada: { idEvento: id } } });
            await tx.jornada.deleteMany({ where: { idEvento: id } });
            const eliminado = await tx.evento.delete({ where: { id } });
            await this.auditar(tx, 'eventos.eliminar', id, `Eliminó el evento "${evento.nombre}" (estaba en borrador)`);
            return { eliminado, imagenes };
        }, { timeout: 20000 });
        // Los archivos se borran al final: si algo falló, el evento conserva su imagen
        for (const imagen of imagenes) {
            await this.imagenEventoService.borrarArchivo(imagen.url);
        }
        return eliminado;
    }

    private async obtenerEvento(id: number, db?: Prisma.TransactionClient) {
        const evento = await this.findOne(id, db);
        if (!evento) {
            throw new NotFoundException('No existe el evento');
        }
        return evento;
    }

    // Qué le falta a cada jornada en Borrador para publicarse (la pantalla lo muestra antes de confirmar)
    async revisarPublicacion(id: number) {
        await this.obtenerEvento(id);
        return this.jornada.revisarPublicacion(id);
    }

    /*
        Publica en un solo paso: si el evento está en Borrador lo activa, y
        publica todas sus jornadas COMPLETAS. Con el evento ya Activo sirve
        para publicar las jornadas que se completaron (o agregaron) después.

        Las incompletas quedan en Borrador. Como eso puede no ser lo que el
        usuario espera, si hay alguna se exige que lo confirme
        (confirmarIncompletas); si no, se rechaza sin tocar nada.
    */
    async publicar(id: number, confirmarIncompletas = false) {
        // Todo o nada: si falla una jornada, ni el evento ni las demás quedan publicados a medias
        await this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, id);
            const evento = await this.obtenerEvento(id, tx);

            if (evento.estado !== 'Borrador' && evento.estado !== 'Activo') {
                throw new ConflictException('Solo se pueden publicar eventos en Borrador o Activos');
            }
            const imagenes = await tx.imagenEvento.count({ where: { idEvento: id } });
            if (imagenes === 0) {
                throw new ConflictException('No se puede publicar un evento sin una imagen publicitaria');
            }

            const revision = await this.jornada.revisarPublicacion(id, tx);
            const completas = revision.filter((r) => r.faltantes.length === 0);
            const incompletas = revision.length - completas.length;

            if (revision.length === 0) {
                throw new ConflictException('El evento no tiene jornadas en borrador para publicar');
            }
            // Un evento activo sin nada para vender no tiene sentido: hace falta al menos una completa
            if (completas.length === 0) {
                throw new ConflictException('Ninguna jornada está completa para publicarse: revisá lo que le falta a cada una');
            }
            if (incompletas > 0 && !confirmarIncompletas) {
                throw new ConflictException(`${incompletas} jornada(s) no están completas y quedarían sin publicar. Confirmá para publicar solo las completas`);
            }

            if (evento.estado === 'Borrador') {
                await tx.evento.update({ where: { id }, data: { estado: 'Activo' } });
            }
            for (const jornada of completas) {
                await this.jornada.publicarEnTransaccion(tx, jornada.id);
            }
            await this.auditar(tx, 'eventos.publicar', id,
                `Publicó el evento "${evento.nombre}": ${completas.length} jornada(s) publicada(s)` +
                (incompletas > 0 ? `, ${incompletas} incompleta(s) quedaron en borrador` : ''));
        // Con margen: son los tickets de todas las jornadas juntas
        }, { timeout: 20000 });
        return this.obtenerEvento(id);
    }

    /*
        Suspende todas las jornadas Activas de una vez. El evento sigue Activo:
        suspender no lo cierra, y cada jornada se puede reprogramar por separado.
    */
    async suspender(id: number) {
        const idsSuspendidas = await this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, id);
            const evento = await this.obtenerEvento(id, tx);

            if (evento.estado !== 'Activo') {
                throw new ConflictException('Solo se pueden suspender las jornadas de un evento Activo');
            }
            const activas = await tx.jornada.findMany({ where: { idEvento: id, estado: 'Activo' }, select: { id: true } });
            const suspendidas = await tx.jornada.updateMany({
                where: { id: { in: activas.map((j) => j.id) }, estado: 'Activo' },
                data: { estado: 'Suspendido' }
            });
            if (suspendidas.count === 0) {
                throw new ConflictException('El evento no tiene jornadas activas para suspender');
            }
            await this.auditar(tx, 'eventos.suspender', id, `Suspendió el evento "${evento.nombre}": ${suspendidas.count} jornada(s) suspendida(s)`);
            return activas.map((j) => j.id);
        }, { timeout: 20000 });
        // Ya guardado: el aviso a los compradores online (un mail por compra, con todas sus jornadas)
        this.avisos.avisarSuspension(idsSuspendidas);

        return this.obtenerEvento(id);
    }

    /*
        Cierra el evento: nada puede quedar en curso. Las jornadas Activas o
        Suspendidas se resuelven antes, una por una, porque cada una tiene su
        propio cierre (finalizar o cancelar).
    */
    async finalizar(id: number, descartarBorradores = false) {
        await this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, id);
            const evento = await this.obtenerEvento(id, tx);

            if (evento.estado !== 'Activo') {
                throw new ConflictException('Solo se pueden finalizar eventos que estén Activos');
            }
            const pendientes = evento.jornadas.filter((j) => j.estado === 'Activo' || j.estado === 'Suspendido');
            if (pendientes.length > 0) {
                throw new ConflictException('El evento todavía tiene jornadas activas o suspendidas: finalizalas o cancelalas primero');
            }
            const cerradas = evento.jornadas.filter((j) => j.estado === 'Finalizado' || j.estado === 'Cancelado');
            if (cerradas.length === 0) {
                throw new ConflictException('El evento no tuvo ninguna jornada: si no se va a realizar, eliminalo');
            }
            await this.validarRendicionesCompletas(tx, id);

            await this.resolverBorradores(tx, id, descartarBorradores);
            await tx.evento.update({ where: { id }, data: { estado: 'Finalizado' } });
            const borradores = evento.jornadas.filter((j) => j.estado === 'Borrador').length;
            await this.auditar(tx, 'eventos.finalizar', id,
                `Finalizó el evento "${evento.nombre}"` + (borradores > 0 ? ` (descartó ${borradores} jornada(s) en borrador)` : ''));
        }, { timeout: 20000 });
        return this.obtenerEvento(id);
    }

    /*
        Finalizar es "el evento está cerrado": ningún local puede seguir con
        tickets sin rendir. Las deudas de plata no frenan el cierre: se siguen
        cobrando con rendiciones de solo pago.
        Cancelar, en cambio, no se bloquea: es una urgencia, y los locales
        rinden después.
    */
    private async validarRendicionesCompletas(db: Prisma.TransactionClient, idEvento: number) {
        const pendientes = await this.ticketsSinRendirPorLocal(idEvento, db);
        if (pendientes.length === 0) return;

        const detalle = pendientes.map((p) => `${p.puntoVenta.nombre} (${p.cantidad})`).join(', ');
        throw new ConflictException(
            `Hay tickets asignados a puntos de venta sin rendir: ${detalle}. Registrá sus rendiciones antes de finalizar el evento`,
        );
    }

    // Cuántos tickets le quedan por rendir a cada local. La usan finalizar (para frenar) y el panel de pendientes (para avisar)
    private async ticketsSinRendirPorLocal(idEvento: number, db: Prisma.TransactionClient = this.prisma) {
        const pendientes = await db.ticketEvento.groupBy({
            by: ['idPuntoVenta'],
            where: ticketsSinRendir(idEvento),
            _count: true,
        });
        if (pendientes.length === 0) return [];

        const puntos = await db.puntoVenta.findMany({
            where: { id: { in: pendientes.map((p) => p.idPuntoVenta as number) } },
            select: { id: true, nombre: true },
        });
        return pendientes.map((p) => ({
            puntoVenta: puntos.find((punto) => punto.id === p.idPuntoVenta) ?? { id: p.idPuntoVenta as number, nombre: 'Punto de venta' },
            cantidad: p._count,
        }));
    }

    /*
        Eventos activos que ya concluyeron todas sus jornadas: solo falta
        cerrarlos. Una jornada concluyó si se finalizó, se canceló o ya pasó
        su horario; una suspendida no (todavía se puede reprogramar). Las de
        Borrador no cuentan: nunca se publicaron y al finalizar se descartan.

        Por cada evento dice qué falta, con los mismos criterios que frena
        finalizar: jornadas que siguen Activas y tickets sin rendir. Se
        muestran todos, sin importar el año: un evento viejo sin cerrar es
        justo el que más importa ver.
    */
    async pendientesDeCierre() {
        const ahora = new Date();
        const activos = await this.prisma.evento.findMany({
            where: { estado: 'Activo' },
            include: { jornadas: this.jornadasOrdenadas },
        });

        const concluidos = activos.filter((evento) => {
            const publicadas = evento.jornadas.filter((j) => j.estado !== 'Borrador');
            return publicadas.length > 0 && publicadas.every(
                (j) => j.estado === 'Finalizado' || j.estado === 'Cancelado' || (j.estado === 'Activo' && j.fechaHoraFin <= ahora),
            );
        });

        const pendientes = await Promise.all(concluidos.map(async (evento) => ({
            id: evento.id,
            nombre: evento.nombre,
            // El más viejo primero: es el que hace más tiempo espera el cierre
            fechaHoraFin: new Date(Math.max(...evento.jornadas.map((j) => j.fechaHoraFin.getTime()))),
            jornadasSinFinalizar: evento.jornadas
                .map((j, i) => ({ id: j.id, nombre: j.nombre || `Jornada ${i + 1}`, estado: j.estado }))
                .filter((j) => j.estado === 'Activo')
                .map(({ id, nombre }) => ({ id, nombre })),
            ticketsSinRendir: await this.ticketsSinRendirPorLocal(evento.id),
            jornadasBorrador: evento.jornadas.filter((j) => j.estado === 'Borrador').length,
        })));
        return pendientes.sort((a, b) => a.fechaHoraFin.getTime() - b.fechaHoraFin.getTime());
    }

    /*
        Cancela de una vez las jornadas que se pueden cancelar, con la misma
        regla que cancelarlas una por una: las suspendidas y las activas que
        todavía no empezaron. Las que ya empezaron se hicieron, así que no se
        tocan: quedan para finalizar.

        El evento NO se cierra: sigue Activo hasta que se finalice, porque los
        locales todavía pueden tener tickets por rendir. Así Finalizado
        siempre significa "no queda nada pendiente". Las jornadas en Borrador
        tampoco se tocan: las resuelve finalizar, como en cualquier otro cierre.
    */
    async cancelar(id: number) {
        const idsACancelar = await this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, id);
            const evento = await this.obtenerEvento(id, tx);

            if (evento.estado !== 'Activo') {
                throw new ConflictException('Solo se pueden cancelar eventos que estén Activos');
            }
            const ahora = new Date();
            const idsACancelar = evento.jornadas
                .filter((j) => j.estado === 'Suspendido' || (j.estado === 'Activo' && j.fechaHoraInicio > ahora))
                .map((j) => j.id);
            if (idsACancelar.length === 0) {
                throw new ConflictException('El evento no tiene jornadas para cancelar: las que ya empezaron se finalizan');
            }

            // Mismo criterio que cancelar una jornada (ver JornadasService.cancelar)
            await tx.entrada.deleteMany({
                where: { idJornada: { in: idsACancelar }, estado: 'Borrador', tickets: { none: {} } }
            });
            await anularTicketsSinVender(tx, idsACancelar);
            await generarDevolucionesPorCancelacion(tx, idsACancelar);
            await tx.jornada.updateMany({ where: { id: { in: idsACancelar } }, data: { estado: 'Cancelado' } });
            await this.auditar(tx, 'eventos.cancelar', id,
                `Canceló el evento "${evento.nombre}": ${idsACancelar.length} jornada(s) cancelada(s), con sus tickets sin vender anulados y las devoluciones generadas`);
            return idsACancelar;
        }, { timeout: 20000 });
        // Ya guardado: el aviso a los compradores online de que su devolución quedó registrada
        this.avisos.avisarCancelacion(idsACancelar);
        return this.obtenerEvento(id);
    }

    /*
        Las jornadas en Borrador nunca se publicaron, así que no quedan en un
        evento cerrado. Borrarlas es irreversible: si el cliente no lo pidió
        de forma explícita, se corta todo antes de tocar nada.
    */
    private async resolverBorradores(tx: Prisma.TransactionClient, idEvento: number, descartar: boolean) {
        const borradores = await tx.jornada.count({ where: { idEvento, estado: 'Borrador' } });
        if (borradores === 0) return;

        if (!descartar) {
            throw new ConflictException(`El evento tiene ${borradores} jornada(s) en borrador que se descartarían. Confirmá que querés descartarlas`);
        }
        // Como en JornadasService.remove: una jornada en Borrador nunca estuvo Activa, sus entradas son seguras de borrar
        await tx.entrada.deleteMany({ where: { jornada: { idEvento, estado: 'Borrador' } } });
        await tx.jornada.deleteMany({ where: { idEvento, estado: 'Borrador' } });
    }
}
