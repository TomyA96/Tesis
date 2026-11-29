import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { frontendUrl } from '../utils/configuracion';
import { plata, registrarAuditoria } from '../auditorias/registrar';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCompraDto } from './dtos/create.compra.dto';
import { EstadoOrden, MedioDevolucion, Prisma } from '@prisma/client';
import { limiteVentaOnline } from '../jornadas/utils/venta-online';
import { liberarReservasVencidas, limiteReservaVencida } from '../entradas/utils/tickets';
import { MercadoPagoService } from '../mercado-pago/mercado-pago.service';
import * as QRCode from 'qrcode';
import { claveDeOrden, esClaveDeOrden } from './utils/clave-orden';
import { MailService } from '../mail/mail.service';
import { armarMailEntradas } from './utils/mail-entradas';
import { emailDeLaCompra } from './utils/comprador';
import { AvisosService } from '../avisos/avisos.service';
import { bloquear, bloquearEventoCompartido } from '../utils/bloqueo';
import { MAX_GRATIS_POR_COMPRADOR, MAX_POR_JORNADA, TOPE_POR_JORNADA } from './utils/limites';

// Cuánto tiempo quedan reservadas las entradas de una compra con pago pendiente
const MINUTOS_RESERVA = 10;

// Hasta cuántas horas después de la compra se sigue mirando si una orden cancelada terminó pagándose
const HORAS_PAGO_TARDIO = 24;

// Para los topes, son del mismo comprador las compras con su DNI o con su email (el que dio en cada compra)
type Comprador = { dni: string; email: string };
const delComprador = ({ dni, email }: Comprador) =>
    ({ OR: [{ cliente: { dni } }, { emailComprador: email }] }) satisfies Prisma.OrdenCompraWhereInput;

// Las compras sin pagar de un comprador en un evento
const pendientesDe = (idEvento: number, comprador: Comprador) => ({
    ...delComprador(comprador),
    estado: 'Pendiente',
    detalles: { some: { entrada: { jornada: { idEvento } } } },
}) satisfies Prisma.OrdenCompraWhereInput;

@Injectable()
export class ComprasService {
    private readonly logger = new Logger(ComprasService.name);

    constructor(
        private prisma: PrismaService,
        private mercadoPago: MercadoPagoService,
        private mail: MailService,
        private avisos: AvisosService,
    ) {}

    async createCompra(compraData: CreateCompraDto) {
        // Lógica para crear una compra en la base de datos usando Prisma
        const { idEvento, entradas, comprador } = compraData;

        const hayRepetidas = new Set(entradas.map((e) => e.idEntrada)).size !== entradas.length;

        if (hayRepetidas) {
            throw new BadRequestException('Error de envio de datos');
        }

        /*
            Si alguna reserva de estos lotes venció, se resuelve antes de buscar
            tickets libres (consultando a Mercado Pago, por eso va fuera de la
            transacción): las que no se pagaron liberan sus entradas.
        */
        await this.resolverReservasVencidas(entradas.map((e) => e.idEntrada));
        // Igual con sus compras sin pagar: si ya se pagaron o se cancelaron, no tienen que frenar esta
        await this.actualizarPendientes(idEvento, comprador);

        // let y no const: se asigna adentro del try, pero se usa después de él
        // (una const declarada dentro del try no existe fuera de sus llaves).
        let ordenRegistrada;
        try {
            ordenRegistrada = await this.prisma.$transaction( async (tx) => {
                // Antes de mirar nada: si la jornada se está suspendiendo o cancelando, se espera y se ve cómo quedó
                await bloquearEventoCompartido(tx, idEvento);

                /*
                    Una compra puede incluir entradas de varias jornadas del mismo evento.
                    Filtrar por idEvento deja afuera, sin avisar, entradas de otro evento.
                */
                const idsPedidos = entradas.map((e) => e.idEntrada);
                const entradasPedidas = await tx.entrada.findMany({
                    where: { id: { in: idsPedidos }, jornada: { idEvento } },
                    include: { jornada: true },
                });

                // Una entrada que no apareció no existe o es de otro evento: no se distingue a propósito
                if (entradasPedidas.length !== idsPedidos.length) {
                    throw new NotFoundException('Una o más entradas solicitadas no están disponibles');
                }
                if (entradasPedidas.some((e) => e.jornada.estado !== 'Activo')) {
                    throw new ConflictException('Uno de los eventos seleccionados no está activo');
                }
                // La venta online cierra unas horas antes del inicio: después, las entradas se venden en la puerta
                if (entradasPedidas.some((e) => e.jornada.fechaHoraInicio <= limiteVentaOnline())) {
                    throw new ConflictException('La venta online de uno de los eventos seleccionados ya cerró');
                }
                // Solo se pueden comprar online las entradas publicadas, habilitadas y no físicas.
                if (entradasPedidas.some((e) => e.estado !== 'Disponible' || !e.habilitada || e.esFisica)) {
                    throw new NotFoundException('Una o más entradas solicitadas no están disponibles');
                }

                const pedidas = entradas.map((pedida) => ({
                    ...pedida,
                    entrada: entradasPedidas.find((e) => e.id === pedida.idEntrada)!,
                }));

                // El tope es por jornada: se suman todos sus lotes (el DTO solo mira cada uno por separado)
                const porJornada = new Map<number, number>();
                for (const p of pedidas) {
                    porJornada.set(p.entrada.idJornada, (porJornada.get(p.entrada.idJornada) ?? 0) + p.cantidad);
                }
                if ([...porJornada.values()].some((cantidad) => cantidad > MAX_POR_JORNADA)) {
                    throw new BadRequestException(TOPE_POR_JORNADA);
                }

                const total = pedidas.reduce(
                    (suma, p) => suma.plus(p.entrada.precio.mul(p.cantidad)),
                    new Prisma.Decimal(0),
                );

                /*
                    Con candados: dos compras a la vez con el mismo DNI o el mismo
                    email se revisan de a una. Se piden siempre en el mismo orden
                    (alfabético), así dos compras no quedan esperándose una a la otra.
                */
                for (const nombre of [`compra:${idEvento}:dni:${comprador.dni}`, `compra:${idEvento}:email:${comprador.email}`]) {
                    await bloquear(tx, nombre);
                }
                await this.exigirSinPendiente(tx, idEvento, comprador);
                const gratis = pedidas.filter((p) => p.entrada.precio.isZero()).reduce((suma, p) => suma + p.cantidad, 0);
                if (gratis > 0) {
                    await this.exigirTopeDeGratuitas(tx, idEvento, comprador, gratis);
                }

                const cliente = await tx.cliente.upsert({
                    where: { dni: comprador.dni },
                    update: {
                        nombre: comprador.nombre,
                        email: comprador.email,
                        telefono: comprador.telefono || undefined,
                    },
                    create: {
                        nombre: comprador.nombre,
                        dni: comprador.dni,
                        email: comprador.email,
                        telefono: comprador.telefono || null,
                    },
                })
                const ordenCompra = await tx.ordenCompra.create({
                    data: {
                        idCliente: cliente.id,
                        // Las entradas y los avisos de esta compra van a este email (ver utils/comprador)
                        emailComprador: comprador.email,
                        canal: 'Online',
                        total: total,
                        estado: 'Pendiente',
                        expiraEn: total.isZero() ? null : new Date(Date.now() + MINUTOS_RESERVA * 60 * 1000),
                        // Qué entradas y cuántas se pidieron, con el precio de este momento
                        detalles: {
                            create: pedidas.map((p) => ({
                                idEntrada: p.idEntrada,
                                cantidad: p.cantidad,
                                precioUnitario: p.entrada.precio,
                                subtotal: p.entrada.precio.mul(p.cantidad),
                            })),
                        },
                    },
                    include: {
                        detalles: { include: { entrada: { select: { descripcion: true } } } },
                    },
                });

                // Las reservas vencidas que nunca llegaron a Mercado Pago vuelven a la venta antes de buscar tickets libres
                await liberarReservasVencidas(tx, idsPedidos);

                /*
                    Los tickets ya existen (se crearon al publicar el lote): comprar
                    es apartar tickets concretos que estén Disponibles. No hace falta
                    controlar la capacidad: el lote nunca tuvo más tickets que lugares.

                    FOR UPDATE deja los elegidos tomados hasta que termine esta
                    compra, y SKIP LOCKED saltea los que otra está tomando en este
                    momento: así dos compras a la vez eligen tickets distintos, sin
                    esperarse ni rechazarse entre sí.
                */
                for (const p of pedidas) {
                    const libres = await tx.$queryRaw<{ id: number }[]>`
                        SELECT id FROM tickets_evento
                        WHERE "idEntrada" = ${p.idEntrada} AND estado = 'Disponible'
                        ORDER BY id
                        LIMIT ${p.cantidad}
                        FOR UPDATE SKIP LOCKED`;
                    if (libres.length < p.cantidad) {
                        // Los que otras compras están tomando todavía figuran libres: si alcanzan, vale reintentar
                        const quedan = await tx.ticketEvento.count({ where: { idEntrada: p.idEntrada, estado: 'Disponible' } });
                        throw new ConflictException(quedan >= p.cantidad
                            ? 'Hubo mucha demanda en este momento, probá de nuevo'
                            : `No quedan suficientes entradas ${p.entrada.descripcion}: quedan ${quedan}`);
                    }
                    await tx.ticketEvento.updateMany({
                        where: { id: { in: libres.map((t) => t.id) } },
                        data: { estado: 'Reservado', idOrden: ordenCompra.id, fechaHora: new Date() },
                    });
                }

                if (total.isZero()) {
                    return await this.aprobarCompra(tx, ordenCompra.id);
                }

                return ordenCompra;

            // Con margen: puede tener que esperar a otra compra del mismo comprador, o a un cambio en el evento
            }, { timeout: 20000 });
        } catch (err) {
            // P2002: dos compras simultáneas intentaron crear al mismo cliente (DNI único).
            // No es un error del usuario: puede reintentar.
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
                throw new ConflictException('Hubo mucha demanda en este momento, probá de nuevo');
            }
            throw err;
        }

        // Compra gratuita: quedó aprobada adentro de la transacción, ya se le pueden mandar las entradas
        if (ordenRegistrada.estado === 'Aprobada') {
            this.notificarAprobacion(ordenRegistrada.id);
        }

        // La transacción ya terminó: la orden está guardada. Si quedó Pendiente (hay algo para
        // cobrar), acá, fuera de la transacción, se le pide el link de pago a Mercado Pago.
        // Va afuera a propósito: una llamada a otro servicio puede tardar o fallar, y no
        // conviene tener la base de datos trabada esperándola.
        if (ordenRegistrada.estado === 'Pendiente') {
            let order;
            try {
                order = await this.mercadoPago.crearOrder({
                    idOrden: ordenRegistrada.id,
                    total: ordenRegistrada.total,
                    emailComprador: comprador.email,
                    minutosVigencia: MINUTOS_RESERVA,
                    items: ordenRegistrada.detalles.map((d) => ({
                        titulo: d.entrada.descripcion,
                        cantidad: d.cantidad,
                        precioUnitario: d.precioUnitario,
                    })),
                });
            } catch (err) {
                // Sin link de pago el cliente no puede pagar: se libera lo que se había reservado
                await this.cancelarOrdenSinCobro(ordenRegistrada.id);
                throw err;
            }

            // Se guarda el id de la order de Mercado Pago: es como el aviso de pago encuentra esta orden
            return await this.prisma.ordenCompra.update({
                where: { id: ordenRegistrada.id },
                data: { idOrdenMercadoPago: order.idOrdenMercadoPago, urlPago: order.urlPago },
                include: { detalles: { include: { entrada: { select: { descripcion: true } } } } },
            });
        }

        return ordenRegistrada;
    }

    private async actualizarPendientes(idEvento: number, comprador: Comprador) {
        const pendientes = await this.prisma.ordenCompra.findMany({
            where: pendientesDe(idEvento, comprador),
            select: { id: true, expiraEn: true },
        });
        for (const { id, expiraEn } of pendientes) {
            try {
                await this.sincronizarPago(id, { vencida: !!expiraEn && expiraEn <= limiteReservaVencida() });
            } catch (err) {
                const motivo = err instanceof Error ? err.message : String(err);
                this.logger.warn(`No se pudo revisar la compra pendiente ${id}: ${motivo}`);
            }
        }
    }

    /*
        Una sola compra sin pagar por comprador (DNI o email) y por evento: así
        no se pueden acumular reservas. La anterior no se cancela (cualquiera
        que sepa el DNI podría anularle la compra a otro mientras está pagando):
        hay que pagarla o esperar a que venza.
    */
    private async exigirSinPendiente(tx: Prisma.TransactionClient, idEvento: number, comprador: Comprador) {
        const pendiente = await tx.ordenCompra.findFirst({
            where: { ...pendientesDe(idEvento, comprador), expiraEn: { gt: limiteReservaVencida() } },
            select: { id: true },
        });
        if (pendiente) {
            throw new ConflictException(
                'Ya hay una compra pendiente de pago con este DNI o email para este evento: terminá el pago o esperá unos minutos y volvé a intentar',
            );
        }
    }

    // Las gratuitas se aprueban en el momento: sin tope, una persona podría quedarse con todas
    private async exigirTopeDeGratuitas(tx: Prisma.TransactionClient, idEvento: number, comprador: Comprador, pedidas: number) {
        const tiene = await tx.ticketEvento.count({
            where: {
                precio: 0,
                estado: { in: ['Vendido', 'Usado'] },
                entrada: { jornada: { idEvento } },
                orden: { estado: 'Aprobada', ...delComprador(comprador) },
            },
        });
        if (tiene + pedidas > MAX_GRATIS_POR_COMPRADOR) {
            throw new ConflictException(
                `Se pueden llevar hasta ${MAX_GRATIS_POR_COMPRADOR} entradas gratuitas por persona en cada evento` +
                (tiene > 0 ? `: con este DNI o email ya se pidieron ${tiene}` : ''),
            );
        }
    }

    /*
        La orden no se pudo cobrar (Mercado Pago no respondió): se cancela y
        sus tickets reservados vuelven a la venta. Solo si sigue Pendiente,
        para no pisar una orden que ya cambió de estado.
    */
    private async cancelarOrdenSinCobro(idOrden: number) {
        await this.prisma.$transaction(async (tx) => {
            const cancelada = await tx.ordenCompra.updateMany({
                where: { id: idOrden, estado: 'Pendiente' },
                data: { estado: 'Cancelada', expiraEn: null },
            });
            if (cancelada.count === 0) return;
            await tx.ticketEvento.updateMany({
                where: { idOrden, estado: 'Reservado' },
                data: { estado: 'Disponible', idOrden: null },
            });
        });
    }

    /*
        Para la pantalla a la que el cliente vuelve después de pagar: confirma
        con Mercado Pago cómo quedó el pago y devuelve el estado de la orden.
        No hace falta esperar al aviso (webhook): si llegó antes, ya está
        aprobada; si no, se aprueba acá. Pide la clave, igual que las entradas.
    */
    async estadoDeCompra(idOrden: number, clave: string) {
        this.exigirClave(idOrden, clave);
        const estado = await this.sincronizarPago(idOrden);
        return { id: idOrden, estado };
    }

    // Con una clave equivocada se responde lo mismo que si la orden no existiera
    private exigirClave(idOrden: number, clave: string) {
        if (!clave || !esClaveDeOrden(idOrden, clave)) {
            throw new NotFoundException('No encontramos esa compra');
        }
    }

    /*
        Lo que el comprador presenta en la puerta: cada ticket con su QR, ya
        como imagen (data URL), así la pantalla no necesita una librería para
        dibujarlo. Con una clave equivocada se responde lo mismo que si la
        orden no existiera: no se le confirma a nadie qué números de orden hay.
    */
    async entradasDeCompra(idOrden: number, clave: string) {
        this.exigirClave(idOrden, clave);
        const orden = await this.prisma.ordenCompra.findUnique({
            where: { id: idOrden },
            include: {
                // El email al que se mandaron las entradas, para decírselo en la pantalla (por si lo escribió mal)
                cliente: { select: { email: true } },
                tickets: {
                    orderBy: { id: 'asc' },
                    include: {
                        entrada: {
                            select: {
                                descripcion: true,
                                jornada: { select: { nombre: true, fechaHoraInicio: true, direccion: true, evento: { select: { nombre: true } } } },
                            },
                        },
                    },
                },
            },
        });
        if (!orden) {
            throw new NotFoundException('No encontramos esa compra');
        }
        if (orden.estado !== 'Aprobada') {
            throw new ConflictException('La compra todavía no está aprobada');
        }

        const entradas = await Promise.all(orden.tickets.map(async (ticket) => ({
            id: ticket.id,
            numero: ticket.numero,
            estado: ticket.estado,
            entrada: ticket.entrada.descripcion,
            evento: ticket.entrada.jornada.evento.nombre,
            jornada: ticket.entrada.jornada.nombre,
            fechaHoraInicio: ticket.entrada.jornada.fechaHoraInicio,
            direccion: ticket.entrada.jornada.direccion,
            codigoQR: ticket.codigoQR,
            imagenQR: await QRCode.toDataURL(ticket.codigoQR, { margin: 1, width: 240 }),
        })));
        return { email: emailDeLaCompra(orden), entradas };
    }

    // El aviso (webhook) de Mercado Pago dice que algo cambió en una order suya: se busca la nuestra.
    async sincronizarPorIdMercadoPago(idOrdenMercadoPago: string) {
        const orden = await this.prisma.ordenCompra.findUnique({
            where: { idOrdenMercadoPago },
            select: { id: true },
        });
        if (!orden) {
            this.logger.warn(`Aviso de Mercado Pago por una order que no conocemos: ${idOrdenMercadoPago}`);
            return;
        }
        await this.sincronizarPago(orden.id);
    }

    /*
        Resuelve las compras que siguen Pendientes con la reserva ya vencida:
        para cada una le pregunta a Mercado Pago. Si se pagó, se aprueba y se
        mandan las entradas (aunque el cliente haya cerrado la página y el aviso
        no haya llegado); si no, se cancela y sus entradas vuelven a la venta.
        Si Mercado Pago no responde, queda como está y se intenta más tarde.

        La llama la revisión de cada minuto (ReservasVencidasService) con
        todas, y la compra con los lotes que se están pidiendo.
    */
    async resolverReservasVencidas(idsEntradas?: number[]) {
        const vencidas = await this.prisma.ordenCompra.findMany({
            where: {
                estado: 'Pendiente',
                expiraEn: { lte: limiteReservaVencida() },
                tickets: idsEntradas ? { some: { idEntrada: { in: idsEntradas } } } : undefined,
            },
            select: { id: true },
            orderBy: { id: 'asc' },
        });
        for (const { id } of vencidas) {
            try {
                const estado = await this.sincronizarPago(id, { vencida: true });
                if (estado !== 'Pendiente') {
                    this.logger.log(`Reserva vencida de la orden ${id}: quedó ${estado}`);
                }
            } catch (err) {
                const motivo = err instanceof Error ? err.message : String(err);
                this.logger.warn(`No se pudo revisar la reserva vencida de la orden ${id} (se vuelve a intentar): ${motivo}`);
            }
        }
    }

    /*
        Un pago puede acreditarse cuando la orden ya se canceló. Normalmente
        avisa Mercado Pago, pero si ese aviso no llega (y el cliente no vuelve a
        la página) nadie se enteraría: acá se vuelve a preguntar por las
        canceladas recientes que tenían un cobro iniciado. Si alguna se pagó,
        queda marcada como pago a devolver; la orden no se reactiva ni se tocan
        entradas.

        La llama la revisión periódica (ReservasVencidasService).
    */
    async revisarPagosTardios() {
        const canceladas = await this.prisma.ordenCompra.findMany({
            where: {
                estado: 'Cancelada',
                idOrdenMercadoPago: { not: null },
                // Las ya marcadas (devueltas o no) no hace falta volver a mirarlas
                pagoADevolverEn: null,
                fechaHora: { gt: new Date(Date.now() - HORAS_PAGO_TARDIO * 60 * 60 * 1000) },
            },
            select: { id: true },
            orderBy: { id: 'asc' },
        });
        for (const { id } of canceladas) {
            try {
                await this.sincronizarPago(id);
            } catch (err) {
                const motivo = err instanceof Error ? err.message : String(err);
                this.logger.warn(`No se pudo revisar si la orden cancelada ${id} se pagó (se vuelve a intentar): ${motivo}`);
            }
        }
    }

    /*
        Le pregunta a Mercado Pago cómo quedó el pago y actualiza la orden en
        consecuencia. Se puede llamar las veces que haga falta (el aviso y la
        pantalla de retorno pueden coincidir): si la orden ya está resuelta, no
        hace nada.
    */
    private async sincronizarPago(idOrden: number, { vencida = false } = {}): Promise<EstadoOrden> {
        const orden = await this.prisma.ordenCompra.findUnique({
            where: { id: idOrden },
            select: { id: true, estado: true, total: true, idOrdenMercadoPago: true },
        });
        if (!orden) {
            throw new NotFoundException('Orden de compra no encontrada');
        }
        // Ya aprobada: no hay nada que consultar
        if (orden.estado === 'Aprobada') {
            return orden.estado;
        }
        // Sin cobro en Mercado Pago no hay a quién preguntar; si además venció, nadie la puede pagar: se cancela
        if (!orden.idOrdenMercadoPago) {
            if (vencida && orden.estado === 'Pendiente') {
                await this.cancelarOrdenSinCobro(orden.id);
                return 'Cancelada';
            }
            return orden.estado;
        }

        const mp = await this.mercadoPago.consultarOrder(orden.idOrdenMercadoPago);

        // El pago está acreditado
        if (mp.status === 'processed' && mp.statusDetail === 'accredited') {
            // Se cobró otro monto que el de la orden: no se aprueba hasta revisarlo
            const cobrado = new Prisma.Decimal(mp.totalAmount || 0);
            if (!cobrado.equals(orden.total)) {
                await this.marcarPagoADevolver(orden.id, `Mercado Pago cobró ${plata(cobrado)} y la compra es de ${plata(orden.total)}`);
                return orden.estado;
            }
            // Pagaron, pero la orden ya se había cancelado y sus entradas se liberaron: hay que devolverles el dinero
            if (orden.estado === 'Cancelada') {
                await this.marcarPagoADevolver(orden.id, 'El pago llegó cuando la compra ya estaba cancelada');
                return orden.estado;
            }
            try {
                const suspendidas = await this.prisma.$transaction(async (tx) => {
                    // Si el evento se está cancelando, se espera: las dos cosas tocan la misma orden y sus entradas
                    await this.compartirEventoDeLaOrden(tx, orden.id);
                    await this.aprobarCompra(tx, orden.id);
                    return tx.jornada.findMany({
                        where: { estado: 'Suspendido', entradas: { some: { tickets: { some: { idOrden: orden.id } } } } },
                        select: { id: true },
                    });
                }, { timeout: 20000 });
                /*
                    Solo llega acá quien aprobó la orden: si el aviso y la pantalla de
                    retorno coinciden, el segundo choca en aprobarCompra (ConflictException)
                    y no entra. Así el mail sale una sola vez.
                */
                this.notificarAprobacion(orden.id);
                // El aviso de la suspensión salió antes de que esta compra tuviera entradas: se le manda ahora
                if (suspendidas.length > 0) {
                    this.avisos.avisarSuspensionDeCompra(orden.id, suspendidas.map((j) => j.id));
                }
                return 'Aprobada';
            } catch (err) {
                if (!(err instanceof ConflictException)) throw err;
                // O la aprobó otro aviso justo antes, o la reserva venció. Se mira cómo quedó.
                const actual = await this.prisma.ordenCompra.findUnique({ where: { id: orden.id }, select: { estado: true } });
                if (actual?.estado === 'Aprobada') return 'Aprobada';
                await this.marcarPagoADevolver(orden.id, 'La reserva venció antes de confirmarse el pago');
                return actual?.estado ?? orden.estado;
            }
        }

        // Mercado Pago la canceló (venció sin pago): se libera lo reservado
        if (mp.status === 'canceled' && orden.estado === 'Pendiente') {
            await this.cancelarOrdenSinCobro(orden.id);
            return 'Cancelada';
        }

        /*
            Venció la reserva y Mercado Pago no tiene un pago acreditado ni en
            curso ("processing": todavía lo está revisando; "processed": cobrado
            con algún detalle a revisar): se cancela y se liberan las entradas.
        */
        if (vencida && orden.estado === 'Pendiente' && mp.status !== 'processing' && mp.status !== 'processed') {
            await this.cancelarOrdenSinCobro(orden.id);
            return 'Cancelada';
        }

        // Cualquier otro estado (creada, en proceso, rechazo de un intento…) dentro del plazo: la orden sigue como está
        return orden.estado;
    }

    // Una compra es de un solo evento: alcanza con mirar su primer renglón
    private async compartirEventoDeLaOrden(tx: Prisma.TransactionClient, idOrden: number) {
        const detalle = await tx.detalleOrdenCompra.findFirst({
            where: { idOrden },
            select: { entrada: { select: { jornada: { select: { idEvento: true } } } } },
        });
        if (detalle) {
            await bloquearEventoCompartido(tx, detalle.entrada.jornada.idEvento);
        }
    }

    /*
        Se cobró y no hay entradas: queda anotado en la orden para que alguien
        devuelva la plata (se ve en Órdenes online). Mercado Pago puede avisar
        varias veces: se anota solo la primera, y una vez devuelto no vuelve a
        aparecer.
    */
    private async marcarPagoADevolver(idOrden: number, motivo: string) {
        const { count } = await this.prisma.ordenCompra.updateMany({
            where: { id: idOrden, pagoADevolverEn: null },
            data: { pagoADevolverEn: new Date(), pagoADevolverMotivo: motivo },
        });
        if (count > 0) {
            this.logger.error(`DEVOLVER DINERO: la orden ${idOrden} se pagó y no tiene entradas. ${motivo}`);
        }
    }

    // Desde el panel: la plata ya se devolvió (por fuera del sistema); queda cuándo, cómo y quién
    async registrarDevolucionDePago(idOrden: number, medio: MedioDevolucion) {
        return this.prisma.$transaction(async (tx) => {
            // La condición es el candado: dos a la vez registran una sola
            const { count } = await tx.ordenCompra.updateMany({
                where: { id: idOrden, pagoADevolverEn: { not: null }, pagoDevueltoEn: null },
                data: { pagoDevueltoEn: new Date(), pagoDevueltoMedio: medio },
            });
            const orden = await tx.ordenCompra.findUnique({ where: { id: idOrden } });
            if (!orden) {
                throw new NotFoundException('Orden de compra no encontrada');
            }
            if (count === 0) {
                throw new ConflictException(
                    orden.pagoDevueltoEn ? 'La devolución de ese pago ya estaba registrada' : 'Esa orden no tiene un pago para devolver',
                );
            }
            await registrarAuditoria(tx, {
                codigo: 'compras.devolverPago',
                descripcion: `Registró la devolución del pago de la orden ${idOrden} (medio: ${medio}). Motivo: ${orden.pagoADevolverMotivo}`,
                tabla: 'OrdenesCompra',
                idRegistro: idOrden,
            });
            return { idOrden, devueltoEn: orden.pagoDevueltoEn };
        });
    }

    /*
        El pago se aprobó: los tickets que la orden tenía apartados pasan a
        Vendido. Si no están todos, la reserva venció y alguien más los compró
        mientras tanto.
    */
    async aprobarCompra(tx: Prisma.TransactionClient, idOrden: number) {
        const orden = await tx.ordenCompra.findUnique({
            where: { id: idOrden },
            include: { detalles: true },
        });

        if (!orden) {
            throw new NotFoundException('Orden de compra no encontrada');
        }

        if (orden.estado !== 'Pendiente') {
            throw new ConflictException('La orden de compra ya fue procesada');
        }

        const pedidos = orden.detalles.reduce((suma, d) => suma + d.cantidad, 0);
        const vendidos = await tx.ticketEvento.updateMany({
            where: { idOrden, estado: 'Reservado' },
            data: { estado: 'Vendido', fechaHora: new Date() },
        });
        if (vendidos.count !== pedidos) {
            throw new ConflictException('La reserva de esta compra venció y sus entradas se liberaron');
        }

        return await tx.ordenCompra.update({
            where: { id: idOrden },
            data: { estado: 'Aprobada', expiraEn: null },
            include: { detalles: { include: { entrada: { select: { descripcion: true } } } } },
        });
    }

    /*
        Manda las entradas apenas se aprueba la compra. Se llama sin await a
        propósito: el aviso de Mercado Pago tiene que contestarse rápido y el
        cliente no tiene por qué esperar al servidor de correo.
        Si el mail falla la compra sigue aprobada (ya se cobró): se deja en el
        log y emailEnviadoEn queda vacío, para reenviarlas desde el panel.
    */
    private notificarAprobacion(idOrden: number) {
        this.enviarEntradas(idOrden).catch((err: unknown) => {
            const motivo = err instanceof Error ? err.message : String(err);
            this.logger.error(`No se pudo enviar el mail de la orden ${idOrden}: ${motivo}`);
        });
    }

    /*
        Reenvío desde el panel (el cliente avisa que no le llegó o que puso mal
        el email). Si viene un email nuevo, se corrige el de esa compra. Primero
        se manda y después se guarda: si el envío falla no cambia nada y el
        usuario ve el error. Queda en la auditoría quién lo reenvió y a dónde.
    */
    async reenviarEntradas(idOrden: number, emailNuevo: string | undefined, idUsuario: number) {
        const { email, emailAnterior } = await this.enviarEntradas(idOrden, emailNuevo);

        const cambioEmail = email !== emailAnterior;
        await this.prisma.$transaction(async (tx) => {
            if (cambioEmail) {
                await tx.ordenCompra.update({ where: { id: idOrden }, data: { emailComprador: email } });
            }
            await registrarAuditoria(tx, {
                idUsuario,
                codigo: 'compras.reenviar',
                descripcion: cambioEmail
                    ? `Reenvió las entradas de la orden ${idOrden} a ${email} (corrigió el email: antes ${emailAnterior})`
                    : `Reenvió las entradas de la orden ${idOrden} a ${email}`,
                idRegistro: idOrden,
                tabla: 'OrdenesCompra',
            });
        });

        return { idOrden, email, emailCorregido: cambioEmail };
    }

    /*
        Arma el mail de una orden aprobada y lo manda (al email de la compra o
        al que se indique). Solo van los tickets que todavía sirven para
        entrar (Vendido): no los usados ni los reembolsados.
        Si sale, se anota cuándo en la orden. Si no, lanza el error.
    */
    private async enviarEntradas(idOrden: number, emailDestino?: string) {
        const orden = await this.prisma.ordenCompra.findUnique({
            where: { id: idOrden },
            include: {
                cliente: true,
                tickets: {
                    where: { estado: 'Vendido' },
                    orderBy: { id: 'asc' },
                    include: {
                        entrada: {
                            select: {
                                id: true,
                                descripcion: true,
                                jornada: { select: { nombre: true, fechaHoraInicio: true, direccion: true, evento: { select: { nombre: true } } } },
                            },
                        },
                    },
                },
            },
        });
        if (!orden) {
            throw new NotFoundException('Orden de compra no encontrada');
        }
        if (orden.estado !== 'Aprobada') {
            throw new ConflictException('Solo se pueden enviar las entradas de una compra aprobada');
        }
        if (!orden.cliente) {
            throw new ConflictException('La orden no tiene un cliente al que enviarle las entradas');
        }
        if (orden.tickets.length === 0) {
            throw new ConflictException('La compra no tiene entradas vigentes para enviar');
        }

        const emailAnterior = emailDeLaCompra(orden)!; // con cliente siempre hay un email
        const email = emailDestino ?? emailAnterior;
        const frontend = frontendUrl();

        const correo = await armarMailEntradas({
            idOrden: orden.id,
            nombreCliente: orden.cliente.nombre,
            email,
            urlCompra: `${frontend}/compra/resultado?orden=${orden.id}&clave=${claveDeOrden(orden.id)}`,
            tickets: orden.tickets.map((ticket) => ({
                id: ticket.id,
                numero: ticket.numero,
                codigoQR: ticket.codigoQR,
                idEntrada: ticket.entrada.id,
                entrada: ticket.entrada.descripcion,
                evento: ticket.entrada.jornada.evento.nombre,
                jornada: ticket.entrada.jornada.nombre,
                fechaHoraInicio: ticket.entrada.jornada.fechaHoraInicio,
                direccion: ticket.entrada.jornada.direccion,
            })),
        });
        await this.mail.enviar(correo);

        await this.prisma.ordenCompra.update({ where: { id: orden.id }, data: { emailEnviadoEn: new Date() } });

        return { email, emailAnterior };
    }
}
