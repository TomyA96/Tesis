import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductoDto } from './dtos/create.producto.dto';
import { UpdateProductoDto } from './dtos/update.producto.dto';
import { mismoNombre } from '../utils/texto';
import { bloquear } from '../utils/bloqueo';
import { Prisma } from '@prisma/client';
import { describirCambios, detalleEdicion, plata, registrarAuditoria, simple } from '../auditorias/registrar';

// Los campos de un producto que se muestran en la auditoría al editarlo
const CAMPOS_PRODUCTO = { nombre: 'Nombre', tipo: ['Tipo', simple], precio: ['Precio', plata], estado: ['Estado', simple] } as const;

@Injectable()
export class ProductosService {
    constructor(private prisma: PrismaService) {}

    findAll() {
        return this.prisma.producto.findMany({ orderBy: { nombre: 'asc' } });
    }

    findOne(id: number) {
        return this.prisma.producto.findUnique({ where: { id } });
    }

    // Producto.nombre no es @unique en el schema: mismo criterio que rubros ("Choripan" = "Choripán").
    private async validarNombreDisponible(nombre: string, idIgnorado?: number, db: Prisma.TransactionClient = this.prisma) {
        const otros = await db.producto.findMany({
            where: { id: idIgnorado ? { not: idIgnorado } : undefined },
            select: { nombre: true },
        });

        if (otros.some((otro) => mismoNombre(otro.nombre, nombre))) {
            throw new ConflictException('Ya existe un producto con ese nombre');
        }
    }

    async create(data: CreateProductoDto) {
        const { estado, ...datosProducto } = data;

        // Revisar el nombre y guardar van juntos, con candado: dos altas al mismo tiempo no pueden crear el mismo (ver utils/bloqueo.ts)
        return this.prisma.$transaction(async (tx) => {
            await bloquear(tx, 'productos');
            await this.validarNombreDisponible(data.nombre, undefined, tx);
            const producto = await tx.producto.create({
                data: { ...datosProducto, estado: estado ?? 'Disponible' },
            });
            await registrarAuditoria(tx, {
                codigo: 'productos.crear',
                descripcion: `Creó el producto "${producto.nombre}" (${producto.tipo}) a ${plata(producto.precio)}`,
                tabla: 'Productos',
                idRegistro: producto.id,
            });
            return producto;
        });
    }

    async update(id: number, data: UpdateProductoDto) {
        const producto = await this.findOne(id);
        if (!producto) {
            throw new NotFoundException('No existe el producto que intentás editar');
        }

        return this.prisma.$transaction(async (tx) => {
            if (data.nombre) {
                await bloquear(tx, 'productos');
                await this.validarNombreDisponible(data.nombre, id, tx);
            }
            const actualizado = await tx.producto.update({ where: { id }, data });
            await registrarAuditoria(tx, {
                codigo: 'productos.editar',
                descripcion: detalleEdicion(`el producto "${producto.nombre}"`, describirCambios(producto, data, CAMPOS_PRODUCTO)),
                tabla: 'Productos',
                idRegistro: id,
            });
            return actualizado;
        });
    }

    async remove(id: number) {
        const producto = await this.findOne(id);
        if (!producto) {
            throw new NotFoundException('No existe el producto que intentás eliminar');
        }

        /*
            Un producto que ya se vendió es parte del historial del buffet: si lo
            borráramos, esas ventas quedarían apuntando a la nada. En ese caso el
            camino correcto es marcarlo como Descontinuado.
        */
        const ventas = await this.prisma.detalleVentaBuffet.count({ where: { idProducto: id } });
        if (ventas !== 0) {
            throw new ConflictException(
                'No se puede eliminar: el producto tiene ventas registradas. Marcalo como Descontinuado en vez de eliminarlo',
            );
        }

        const eventos = await this.prisma.productoEvento.count({ where: { idProducto: id } });
        if (eventos !== 0) {
            throw new ConflictException('No se puede eliminar: el producto está asignado a uno o más eventos');
        }

        return this.prisma.$transaction(async (tx) => {
            const eliminado = await tx.producto.delete({ where: { id } });
            await registrarAuditoria(tx, {
                codigo: 'productos.eliminar',
                descripcion: `Eliminó el producto "${producto.nombre}"`,
                tabla: 'Productos',
                idRegistro: id,
            });
            return eliminado;
        });
    }
}
