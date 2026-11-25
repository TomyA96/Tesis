import { randomUUID } from 'crypto';
import { EstadoTicket, Prisma } from '@prisma/client';

/*
    Funciones sobre los tickets de un lote que usan varios servicios
    (entradas, jornadas, eventos, compras). Reciben la transacción de quien
    llama: así forman parte de la misma operación, todo o nada.
*/

// Un ticket Anulado o Reembolsado ya no ocupa un lugar en la jornada
export const TICKETS_QUE_NO_OCUPAN: EstadoTicket[] = ['Anulado', 'Reembolsado'];

type LoteAEmitir = { id: number; cantidad: number; precio: Prisma.Decimal };

/*
    El código que va dentro del QR de un ticket: "lote-número-azar".

    - No puede repetirse: la base no admite dos tickets con el mismo lote y
      número (@@unique en el schema), así que dos códigos nunca empiezan igual,
      aunque la parte al azar se repitiera.
    - No se puede adivinar: conserva el UUID aleatorio completo. El lote y el
      número no son secretos (van impresos en el ticket), y solos no sirven
      para entrar.

    Es el ÚNICO lugar donde se arma el código. Los tickets emitidos antes (un
    UUID solo) siguen valiendo: el control de acceso busca el texto completo.
*/
export const generarCodigoQR = (idEntrada: number, numero: string) =>
    `${idEntrada}-${numero}-${randomUUID()}`;

/*
    Arma (sin guardar) TODOS los tickets del lote, numerados del 1 a la
    cantidad. Las online nacen Disponibles (a la venta) y las físicas
    Impresas. Separado de guardarlos para que imprimir pueda armar el PDF
    antes: si el PDF falla, no queda nada guardado.
*/
export const armarTicketsDelLote = (entrada: LoteAEmitir, estado: 'Disponible' | 'Impreso') =>
    Array.from({ length: entrada.cantidad }, (_, i) => ({
        idEntrada: entrada.id,
        codigoQR: generarCodigoQR(entrada.id, String(i + 1)),
        numero: String(i + 1),
        precio: entrada.precio,
        estado,
    }));

// Publicar un lote online: el lote pasa a Disponible y se crean sus tickets a la venta
export const publicarLoteOnline = async (tx: Prisma.TransactionClient, entrada: LoteAEmitir) => {
    await tx.ticketEvento.createMany({ data: armarTicketsDelLote(entrada, 'Disponible') });
    return tx.entrada.update({ where: { id: entrada.id }, data: { estado: 'Disponible' } });
};

/*
    Al cerrar una jornada, sus tickets que no se vendieron no se borran: se
    anulan, así queda registro de qué se emitió y qué pasó con cada uno (y
    un QR que ande dando vueltas figura como anulado, no como inexistente).

    Igual al finalizar que al cancelar: se anulan los online sin vender y
    los físicos que el organizador tiene en mano (Impreso). Los que están en
    un local (Asignado) NO: el local pudo haber vendido algunos, y eso solo
    se sabe en la rendición. Quedan pendientes hasta que el local rinda.
*/
export const anularTicketsSinVender = async (tx: Prisma.TransactionClient, idsJornadas: number[]) => {
    const estados: EstadoTicket[] = ['Disponible', 'Reservado', 'Impreso'];
    const tickets = { entrada: { idJornada: { in: idsJornadas } }, estado: { in: estados } };

    // Las compras que esperaban el pago de estos tickets ya no se pueden concretar
    await tx.ordenCompra.updateMany({
        where: { estado: 'Pendiente', tickets: { some: tickets } },
        data: { estado: 'Cancelada' },
    });
    await tx.ticketEvento.updateMany({ where: tickets, data: { estado: 'Anulado' } });
};

/*
    Margen después de expiraEn antes de dar por vencida una reserva. El plazo
    de Mercado Pago empieza a correr unos segundos después que el nuestro (se
    crea su orden cuando la nuestra ya está guardada): sin margen se podría
    cancelar una compra que todavía se puede pagar.
*/
const MARGEN_VENCIMIENTO_MS = 60 * 1000;

// Las reservas con expiraEn anterior a este momento están vencidas
export const limiteReservaVencida = (ahora: Date = new Date()): Date => new Date(ahora.getTime() - MARGEN_VENCIMIENTO_MS);

/*
    Una compra con el pago pendiente aparta sus tickets (Reservado) hasta
    expiraEn. Cuando vence, quien decide qué pasa es la revisión de reservas
    vencidas (ComprasService.resolverReservasVencidas), que primero le
    pregunta a Mercado Pago si se pagó.

    Acá, adentro de una transacción (donde no se puede esperar a otro
    servicio), solo se liberan las que nunca llegaron a Mercado Pago: esas
    nadie las pudo pagar.
*/
export const liberarReservasVencidas = async (tx: Prisma.TransactionClient, idsEntradas: number[]) => {
    const vencida = { estado: 'Pendiente', expiraEn: { lte: limiteReservaVencida() }, idOrdenMercadoPago: null } as const;
    const ordenes = await tx.ordenCompra.findMany({
        where: { ...vencida, tickets: { some: { idEntrada: { in: idsEntradas } } } },
        select: { id: true },
    });
    if (ordenes.length === 0) return;

    const idsOrdenes = ordenes.map((o) => o.id);
    await tx.ticketEvento.updateMany({
        where: { idOrden: { in: idsOrdenes }, estado: 'Reservado' },
        data: { estado: 'Disponible', idOrden: null },
    });
    await tx.ordenCompra.updateMany({ where: { id: { in: idsOrdenes } }, data: { estado: 'Cancelada' } });
};

/*
    Cuántos lugares de cada jornada están comprometidos. Un lote en Borrador
    todavía no tiene tickets: cuenta su cantidad. Uno publicado o impreso
    cuenta sus tickets vigentes (los anulados o reembolsados liberan su
    lugar). `excluirIdEntrada` es para editar un lote sin contarlo dos veces.
*/
export const lugaresOcupados = async (
    db: Prisma.TransactionClient,
    idsJornadas: number[],
    excluirIdEntrada?: number,
): Promise<Map<number, number>> => {
    const entradas = await db.entrada.findMany({
        where: {
            idJornada: { in: idsJornadas },
            id: excluirIdEntrada === undefined ? undefined : { not: excluirIdEntrada },
        },
        select: {
            idJornada: true,
            estado: true,
            cantidad: true,
            _count: { select: { tickets: { where: { estado: { notIn: TICKETS_QUE_NO_OCUPAN } } } } },
        },
    });

    const ocupados = new Map<number, number>(idsJornadas.map((id) => [id, 0]));
    for (const entrada of entradas) {
        const lugares = entrada.estado === 'Borrador' ? entrada.cantidad : entrada._count.tickets;
        ocupados.set(entrada.idJornada, (ocupados.get(entrada.idJornada) ?? 0) + lugares);
    }
    return ocupados;
};

/*
    Tickets de un evento que todavía tiene que rendir un local: los que
    tiene en su poder (Asignado) y los que ya pasaron por el control de
    acceso (Usado) sin haber entrado en ninguna rendición. Con
    `idPuntoVenta` se limita a un local.
*/
export const ticketsSinRendir = (idEvento: number, idPuntoVenta?: number): Prisma.TicketEventoWhereInput => ({
    idPuntoVenta: idPuntoVenta ?? { not: null },
    idRendicion: null,
    estado: { in: ['Asignado', 'Usado'] },
    entrada: { jornada: { idEvento } },
});

/*
    Al reprogramar una jornada que se suspendió después de empezar, los que
    ya habían entrado tienen que poder volver a entrar en la fecha nueva:
    cada ticket Usado de la jornada vuelve al estado que tenía antes de
    entrar. Los registros de acceso no se borran (quedan como historia).

    A qué estado vuelve:
    - De un punto de venta: Asignado si el local todavía no lo rindió (sigue
      pendiente de rendición, como antes), o Vendido si ya lo rindió.
    - Si no, el que guardó el acceso (Vendido, o Impreso si entró sin venta
      registrada). En los accesos viejos, sin ese dato, se deduce: Vendido si
      tiene orden online o venta en puerta, Impreso si no.

    Devuelve cuántos tickets volvieron a ser válidos.
*/
export const revalidarUsados = async (tx: Prisma.TransactionClient, idJornada: number) => {
    const usados = await tx.ticketEvento.findMany({
        where: { entrada: { idJornada }, estado: 'Usado' },
        select: {
            id: true,
            idOrden: true,
            idVentaPuerta: true,
            idPuntoVenta: true,
            idRendicion: true,
            accesos: { select: { estadoAnterior: true }, orderBy: { fechaHora: 'desc' }, take: 1 },
        },
    });

    const estadoAlQueVuelve = (t: (typeof usados)[number]): EstadoTicket => {
        if (t.idPuntoVenta !== null) return t.idRendicion !== null ? 'Vendido' : 'Asignado';
        return t.accesos[0]?.estadoAnterior ?? (t.idOrden !== null || t.idVentaPuerta !== null ? 'Vendido' : 'Impreso');
    };

    const porEstado = new Map<EstadoTicket, number[]>();
    for (const t of usados) {
        const estado = estadoAlQueVuelve(t);
        porEstado.set(estado, [...(porEstado.get(estado) ?? []), t.id]);
    }
    for (const [estado, ids] of porEstado) {
        // La condición sobre Usado es el candado: si alguno cambió mientras tanto, no se lo pisa
        await tx.ticketEvento.updateMany({ where: { id: { in: ids }, estado: 'Usado' }, data: { estado } });
    }
    return usados.length;
};
