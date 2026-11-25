import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePuntoVentaDto } from './dtos/create.punto-venta.dto';
import { UpdatePuntoVentaDto } from './dtos/update.punto-venta.dto';
import { mismoNombre } from '../utils/texto';
import { bloquear } from '../utils/bloqueo';
import { Prisma } from '@prisma/client';
import { describirCambios, detalleEdicion, registrarAuditoria, simple } from '../auditorias/registrar';

/*
    Los puntos de venta son los locales (quioscos, tiendas, la municipalidad)
    a los que se les reparten tickets físicos para que los vendan. Después
    rinden cuentas de lo que vendieron.
*/
@Injectable()
export class PuntoVentaService {
    constructor(private prisma: PrismaService) {}

    findAll() {
        return this.prisma.puntoVenta.findMany({ orderBy: { nombre: 'asc' } });
    }

    findOne(id: number) {
        return this.prisma.puntoVenta.findUnique({ where: { id } });
    }

    private async obtener(id: number) {
        const puntoVenta = await this.findOne(id);
        if (!puntoVenta) {
            throw new NotFoundException('No existe el punto de venta');
        }
        return puntoVenta;
    }

    // PuntoVenta.nombre no es @unique: se controla acá, sin distinguir mayúsculas ni tildes (igual que proveedores)
    private async validarNombreDisponible(nombre: string, idIgnorado?: number, db: Prisma.TransactionClient = this.prisma) {
        const otros = await db.puntoVenta.findMany({
            where: { id: idIgnorado ? { not: idIgnorado } : undefined },
            select: { nombre: true },
        });

        if (otros.some((otro) => mismoNombre(otro.nombre, nombre))) {
            throw new ConflictException('Ya existe un punto de venta con ese nombre');
        }
    }

    // El DTO ya recorta los textos (limpiarTexto): acá llegan sin espacios en los extremos
    async create(data: CreatePuntoVentaDto) {
        // Revisar el nombre y guardar van juntos, con candado: dos altas al mismo tiempo no pueden crear el mismo (ver utils/bloqueo.ts)
        return this.prisma.$transaction(async (tx) => {
            await bloquear(tx, 'puntos-venta');
            await this.validarNombreDisponible(data.nombre, undefined, tx);
            // Un punto de venta nuevo siempre nace activo: desactivarlo es una acción posterior
            const puntoVenta = await tx.puntoVenta.create({
                data: { ...data, estado: data.estado ?? 'Activo' },
            });
            await registrarAuditoria(tx, {
                codigo: 'puntosVenta.crear',
                descripcion: `Creó el punto de venta "${puntoVenta.nombre}"`,
                tabla: 'PuntosVenta',
                idRegistro: puntoVenta.id,
            });
            return puntoVenta;
        });
    }

    async update(id: number, data: UpdatePuntoVentaDto) {
        const anterior = await this.obtener(id);

        return this.prisma.$transaction(async (tx) => {
            if (data.nombre) {
                await bloquear(tx, 'puntos-venta');
                await this.validarNombreDisponible(data.nombre, id, tx);
            }
            const actualizado = await tx.puntoVenta.update({ where: { id }, data });
            await registrarAuditoria(tx, {
                codigo: 'puntosVenta.editar',
                descripcion: detalleEdicion(
                    `el punto de venta "${anterior.nombre}"`,
                    describirCambios(anterior, data, { nombre: 'Nombre', telefono: 'Teléfono', estado: ['Estado', simple] }),
                ),
                tabla: 'PuntosVenta',
                idRegistro: id,
            });
            return actualizado;
        });
    }

    async remove(id: number) {
        const puntoVenta = await this.obtener(id);

        /*
            Si alguna vez se le asignaron tickets, el local forma parte de la
            historia de esas ventas y rendiciones: no se borra, se desactiva.
            No alcanza con mirar los tickets que tiene hoy: si se le quitaron
            después de una entrega, la entrega (y su comprobante) sigue
            apuntando a él, y borrarlo daba un error 500 de la base.
        */
        const [tickets, entregas, rendiciones] = await Promise.all([
            this.prisma.ticketEvento.count({ where: { idPuntoVenta: id } }),
            this.prisma.entrega.count({ where: { idPuntoVenta: id } }),
            this.prisma.rendicion.count({ where: { idPuntoVenta: id } }),
        ]);
        if (tickets + entregas + rendiciones > 0) {
            throw new ConflictException(
                'No se puede eliminar: el punto de venta ya tuvo tickets asignados. Desactivalo en vez de eliminarlo',
            );
        }

        return this.prisma.$transaction(async (tx) => {
            const eliminado = await tx.puntoVenta.delete({ where: { id } });
            await registrarAuditoria(tx, {
                codigo: 'puntosVenta.eliminar',
                descripcion: `Eliminó el punto de venta "${puntoVenta.nombre}"`,
                tabla: 'PuntosVenta',
                idRegistro: id,
            });
            return eliminado;
        });
    }
}
