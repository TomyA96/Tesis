import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { frontendUrl } from '../utils/configuracion';
import { registrarAuditoria } from '../auditorias/registrar';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCompraDto } from './dtos/create.compra.dto';
import { EstadoOrden, Prisma } from '@prisma/client';
import { limiteVentaOnline } from '../jornadas/utils/venta-online';
import { liberarReservasVencidas, limiteReservaVencida } from '../entradas/utils/tickets';
import { MercadoPagoService } from '../mercado-pago/mercado-pago.service';
import * as QRCode from 'qrcode';
import { claveDeOrden, esClaveDeOrden } from './utils/clave-orden';
import { MailService } from '../mail/mail.service';
import { armarMailEntradas } from './utils/mail-entradas';

// Cuánto tiempo quedan reservadas las entradas de una compra con pago pendiente
const MINUTOS_RESERVA = 10;

@Injectable()
export class ComprasService {
    private readonly logger = new Logger(ComprasService.name);

    constructor(
        private prisma: PrismaService,
        private mercadoPago: MercadoPagoService,
        private mail: MailService,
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

        // let y no const: se asigna adentro del try, pero se usa después de él
        // (una const declarada dentro del try no existe fuera de sus llaves).
        let ordenRegistrada;
        try {
            ordenRegistrada = await this.prisma.$transaction( async (tx) => {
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

                const total = pedidas.reduce(
                    (suma, p) => suma.plus(p.entrada.precio.mul(p.cantidad)),
                    new Prisma.Decimal(0),
                );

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

                    Dos compras a la vez pueden elegir los mismos tickets. El
                    updateMany solo cambia los que SIGUEN Disponibles: la base hace
                    esperar a la segunda hasta que la primera termine, y entonces ya
                    no los encuentra libres. Si apartó menos de los pedidos, otro se
                    los llevó: se cancela todo (la transacción se deshace).
                */
                for (const p of pedidas) {
                    const libres = await tx.ticketEvento.findMany({
                        where: { idEntrada: p.idEntrada, estado: 'Disponible' },
                        orderBy: { id: 'asc' },
                        take: p.cantidad,
                        select: { id: true },
                    });
                    if (libres.length < p.cantidad) {
                        throw new ConflictException(`No quedan suficientes entradas ${p.entrada.descripcion}: quedan ${libres.length}`);
                    }
                    const apartados = await tx.ticketEvento.updateMany({
                        where: { id: { in: libres.map((t) => t.id) }, estado: 'Disponible' },
                        data: { estado: 'Reservado', idOrden: ordenCompra.id, fechaHora: new Date() },
                    });
                    if (apartados.count < p.cantidad) {
                        throw new ConflictException('Hubo mucha demanda en este momento, probá de nuevo');
                    }
                }

                if (total.isZero()) {
                    return await this.aprobarCompra(tx, ordenCompra.id);
                }

                return ordenCompra;

            });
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
        aprobada; si no, se aprueba acá.
    */
    async estadoDeCompra(idOrden: number) {
        const estado = await this.sincronizarPago(idOrden);
        return { id: idOrden, estado };
    }

    /*
        Lo que el comprador presenta en la puerta: cada ticket con su QR, ya
        como imagen (data URL), así la pantalla no necesita una librería para
        dibujarlo. Con una clave equivocada se responde lo mismo que si la
        orden no existiera: no se le confirma a nadie qué números de orden hay.
    */
    async entradasDeCompra(idOrden: number, clave: string) {
        if (!clave || !esClaveDeOrden(idOrden, clave)) {
            throw new NotFoundException('No encontramos esa compra');
        }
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
        return { email: orden.cliente?.email ?? null, entradas };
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
            if (!new Prisma.Decimal(mp.totalAmount || 0).equals(orden.total)) {
                this.logger.error(`La orden ${orden.id} se cobró por ${mp.totalAmount} y su total es ${orden.total}: no se aprobó`);
                return orden.estado;
            }
            // Pagaron, pero la orden ya se había cancelado y sus entradas se liberaron: hay que devolverles el dinero
            if (orden.estado === 'Cancelada') {
                this.logger.error(`DEVOLVER DINERO: la orden ${orden.id} se pagó en Mercado Pago (${orden.idOrdenMercadoPago}) pero ya estaba cancelada`);
                return orden.estado;
            }
            try {
                await this.prisma.$transaction((tx) => this.aprobarCompra(tx, orden.id));
                /*
                    Solo llega acá quien aprobó la orden: si el aviso y la pantalla de
                    retorno coinciden, el segundo choca en aprobarCompra (ConflictException)
                    y no entra. Así el mail sale una sola vez.
                */
                this.notificarAprobacion(orden.id);
                return 'Aprobada';
            } catch (err) {
                if (!(err instanceof ConflictException)) throw err;
                // O la aprobó otro aviso justo antes, o la reserva venció. Se mira cómo quedó.
                const actual = await this.prisma.ordenCompra.findUnique({ where: { id: orden.id }, select: { estado: true } });
                if (actual?.estado === 'Aprobada') return 'Aprobada';
                this.logger.error(`DEVOLVER DINERO: la orden ${orden.id} se pagó (${orden.idOrdenMercadoPago}) pero no se pudo aprobar: ${err.message}`);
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
        el email). Si viene un email nuevo, se corrige el del cliente. Primero
        se manda y después se guarda: si el envío falla no cambia nada y el
        usuario ve el error. Queda en la auditoría quién lo reenvió y a dónde.
    */
    async reenviarEntradas(idOrden: number, emailNuevo: string | undefined, idUsuario: number) {
        const { email, emailAnterior, idCliente } = await this.enviarEntradas(idOrden, emailNuevo);

        const cambioEmail = email !== emailAnterior;
        await this.prisma.$transaction(async (tx) => {
            if (cambioEmail) {
                await tx.cliente.update({ where: { id: idCliente }, data: { email } });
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
        Arma el mail de una orden aprobada y lo manda (al email del cliente o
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

        const email = emailDestino ?? orden.cliente.email;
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

        return { email, emailAnterior: orden.cliente.email, idCliente: orden.cliente.id };
    }
}
