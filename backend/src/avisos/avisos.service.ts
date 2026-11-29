import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { claveDeOrden } from '../compras/utils/clave-orden';
import { frontendUrl } from '../utils/configuracion';
import { armarMailCancelacion, armarMailReprogramacion, armarMailSuspension, type DatosAviso } from './utils/mail-avisos';
import { compradorDeLaCompra } from '../compras/utils/comprador';

const formatoPesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' });

/*
    Avisos por mail a los compradores online cuando una jornada se suspende,
    se reprograma o se cancela (son los únicos con email: los de boletería y puntos de
    venta no dejan sus datos).

    Se llaman DESPUÉS de guardar el cambio y sin esperar el resultado: el
    mail sale por SMTP, puede tardar o fallar, y eso no tiene que frenar ni
    deshacer la suspensión. Si un envío falla, queda en el log del backend.
*/
@Injectable()
export class AvisosService {
    private readonly logger = new Logger(AvisosService.name);

    constructor(
        private prisma: PrismaService,
        private mail: MailService,
    ) {}

    // Las compras online con entradas en esas jornadas, agrupadas por orden (un mail por compra)
    private async comprasAfectadas(idsJornadas: number[], idOrden?: number) {
        const tickets = await this.prisma.ticketEvento.findMany({
            where: { entrada: { idJornada: { in: idsJornadas } }, idOrden: idOrden ?? { not: null }, estado: { in: ['Vendido', 'Usado'] } },
            select: {
                idOrden: true,
                precio: true,
                estado: true,
                reembolso: { select: { estado: true } },
                orden: { select: { emailComprador: true, cliente: { select: { nombre: true, email: true } } } },
                entrada: { select: { jornada: { select: { id: true, nombre: true, fechaHoraInicio: true, evento: { select: { nombre: true } } } } } },
            },
        });
        const porOrden = new Map<number, typeof tickets>();
        for (const t of tickets) {
            porOrden.set(t.idOrden as number, [...(porOrden.get(t.idOrden as number) ?? []), t]);
        }
        return [...porOrden.entries()].flatMap(([idOrden, deLaOrden]) => {
            const cliente = compradorDeLaCompra(deLaOrden[0].orden);
            if (!cliente?.email) return [];
            const jornadas = new Map(deLaOrden.map((t) => [t.entrada.jornada.id, t.entrada.jornada]));
            const datos: DatosAviso = {
                idOrden,
                nombreCliente: cliente.nombre,
                email: cliente.email,
                evento: deLaOrden[0].entrada.jornada.evento.nombre,
                jornadas: [...jornadas.values()].sort((a, b) => a.fechaHoraInicio.getTime() - b.fechaHoraInicio.getTime()),
            };
            return [{ datos, tickets: deLaOrden }];
        });
    }

    private enviar(correos: { idOrden: number; correo: Parameters<MailService['enviar']>[0] }[], que: string) {
        for (const { idOrden, correo } of correos) {
            this.mail
                .enviar(correo)
                .catch((err: unknown) =>
                    this.logger.error(`No se pudo mandar el aviso de ${que} de la orden ${idOrden}: ${err instanceof Error ? err.message : String(err)}`),
                );
        }
    }

    // Jornada(s) suspendida(s): el aviso, con el link para pedir la devolución si tiene entradas pagas sin usar
    avisarSuspension(idsJornadas: number[]) {
        this.mandarSuspension(idsJornadas);
    }

    // Lo mismo para una sola compra: la que se pagó cuando la jornada ya estaba suspendida
    avisarSuspensionDeCompra(idOrden: number, idsJornadas: number[]) {
        this.mandarSuspension(idsJornadas, idOrden);
    }

    private mandarSuspension(idsJornadas: number[], idOrden?: number) {
        this.comprasAfectadas(idsJornadas, idOrden)
            .then((compras) =>
                this.enviar(
                    compras.map(({ datos, tickets }) => {
                        const puedePedir = tickets.some((t) => t.estado === 'Vendido' && Number(t.precio) > 0 && (!t.reembolso || t.reembolso.estado === 'Rechazado'));
                        const urlDevolucion = puedePedir
                            ? `${frontendUrl()}/compra/devolucion?orden=${datos.idOrden}&clave=${claveDeOrden(datos.idOrden)}`
                            : null;
                        return { idOrden: datos.idOrden, correo: armarMailSuspension({ ...datos, urlDevolucion }) };
                    }),
                    'suspensión',
                ),
            )
            .catch((err: unknown) => this.logger.error(`No se pudieron preparar los avisos de suspensión: ${String(err)}`));
    }

    // Jornada reprogramada: la nueva fecha (la jornada ya está guardada con ella) y que las entradas siguen valiendo
    avisarReprogramacion(idJornada: number, fechaAnterior: Date) {
        this.comprasAfectadas([idJornada])
            .then((compras) =>
                this.enviar(
                    compras.map(({ datos, tickets }) => ({
                        idOrden: datos.idOrden,
                        correo: armarMailReprogramacion({
                            ...datos,
                            fechaAnterior,
                            devolucionesPendientes: tickets.filter((t) => t.reembolso?.estado === 'Pendiente').length,
                        }),
                    })),
                    'reprogramación',
                ),
            )
            .catch((err: unknown) => this.logger.error(`No se pudieron preparar los avisos de reprogramación: ${String(err)}`));
    }

    // Jornada(s) cancelada(s): el aviso de que la devolución ya quedó registrada (se generó sola al cancelar)
    avisarCancelacion(idsJornadas: number[]) {
        this.comprasAfectadas(idsJornadas)
            .then((compras) =>
                this.enviar(
                    compras.map(({ datos, tickets }) => {
                        const pendientes = tickets.filter((t) => t.reembolso?.estado === 'Pendiente');
                        const monto = pendientes.reduce((suma, t) => suma + Number(t.precio), 0);
                        return {
                            idOrden: datos.idOrden,
                            correo: armarMailCancelacion({ ...datos, montoADevolver: monto > 0 ? formatoPesos.format(monto) : null }),
                        };
                    }),
                    'cancelación',
                ),
            )
            .catch((err: unknown) => this.logger.error(`No se pudieron preparar los avisos de cancelación: ${String(err)}`));
    }
}
