import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AsignarProductosDto } from './dtos/asignar.productos.dto';
import { AgregarProductosLoteDto } from './dtos/agregar.productos-lote.dto';
import { cambioDeLista, registrarAuditoria } from '../auditorias/registrar';
import { bloquear } from '../utils/bloqueo';

@Injectable()
export class ProductoEventoService {
    constructor(private prisma: PrismaService) {}

    // Se aplana a Producto[] (mismo criterio que los rubros de un proveedor)
    async findByEvento(idEvento: number) {
        // Pedir la lista de un evento que no existe no es "una lista vacía"
        if (!(await this.prisma.evento.findUnique({ where: { id: idEvento }, select: { id: true } }))) {
            throw new NotFoundException('El evento indicado no existe');
        }
        const filas = await this.prisma.productoEvento.findMany({
            where: { idEvento },
            include: { producto: true },
            orderBy: { producto: { nombre: 'asc' } },
        });

        return filas.map((fila) => fila.producto);
    }

    /*
        Agrega los mismos productos a las listas de varios eventos activos. Solo
        suma: lo que cada evento ya tenía queda como estaba (para quitar se entra
        al evento, que revisa si ya hubo ventas). O se actualizan todos o ninguno.
    */
    async agregarALote({ idsEventos, idsProductos }: AgregarProductosLoteDto) {
        return this.prisma.$transaction(async (tx) => {
            // El mismo candado que al guardar la lista de un evento
            await bloquear(tx, 'productos');

            const eventos = await tx.evento.findMany({ where: { id: { in: idsEventos } }, orderBy: { id: 'asc' } });
            if (eventos.length !== idsEventos.length) {
                throw new NotFoundException('Alguno de los eventos elegidos no existe');
            }
            const noActivos = eventos.filter((evento) => evento.estado !== 'Activo');
            if (noActivos.length > 0) {
                throw new ConflictException(
                    `Solo se pueden asignar productos a eventos activos. No lo están: ${noActivos.map((e) => e.nombre).join(', ')}`,
                );
            }

            const productos = await tx.producto.findMany({ where: { id: { in: idsProductos } }, orderBy: { nombre: 'asc' } });
            if (productos.length !== idsProductos.length) {
                throw new BadRequestException('Uno de los productos indicados no existe');
            }
            const descontinuados = productos.filter((producto) => producto.estado === 'Descontinuado');
            if (descontinuados.length > 0) {
                throw new ConflictException(
                    `No se pueden agregar productos descontinuados: ${descontinuados.map((p) => p.nombre).join(', ')}`,
                );
            }

            const yaAsignados = await tx.productoEvento.findMany({
                where: { idEvento: { in: idsEventos }, idProducto: { in: idsProductos } },
            });

            let eventosModificados = 0;
            for (const evento of eventos) {
                const nuevos = productos.filter(
                    (p) => !yaAsignados.some((fila) => fila.idEvento === evento.id && fila.idProducto === p.id),
                );
                if (nuevos.length === 0) continue;

                await tx.productoEvento.createMany({
                    data: nuevos.map((p) => ({ idEvento: evento.id, idProducto: p.id })),
                });
                // Un registro por evento, igual que al guardar su lista
                await registrarAuditoria(tx, {
                    codigo: 'productos.armarLista',
                    descripcion: `Cambió la lista de productos del evento "${evento.nombre}". ` +
                        cambioDeLista('Productos', [], nuevos.map((p) => p.nombre)),
                    tabla: 'Eventos',
                    idRegistro: evento.id,
                });
                eventosModificados++;
            }

            return { eventosModificados, eventosSinCambios: eventos.length - eventosModificados };
        });
    }

    /*
        Reemplaza la lista completa del evento: se calcula qué productos se agregan
        y cuáles se quitan respecto de lo que ya estaba, y se valida cada grupo.
    */
    async asignar(idEvento: number, data: AsignarProductosDto) {
        await this.prisma.$transaction(async (tx) => {
            /*
                Revisar y guardar van juntos: mientras tanto no se vende ni se
                cambia ningún producto (ver venta-buffet.service), y si otro está
                guardando la lista, este espera y compara contra lo que dejó.
            */
            await bloquear(tx, 'productos');

            const evento = await tx.evento.findUnique({ where: { id: idEvento } });
            if (!evento) {
                throw new NotFoundException('El evento indicado no existe');
            }
            // Mismo criterio que las entradas: un evento cerrado ya es historia
            if (evento.estado === 'Finalizado') {
                throw new ConflictException('No se puede modificar la lista de productos de un evento finalizado');
            }
            // Mismo criterio que los movimientos financieros: un evento que todavía no se publicó no se decidió hacer
            if (evento.estado === 'Borrador') {
                throw new ConflictException('No se pueden asignar productos a un evento en borrador');
            }

            // Set elimina ids repetidos
            const idsNuevos = [...new Set(data.idsProductos)];

            const asignadosActuales = await tx.productoEvento.findMany({
                where: { idEvento },
                select: { idProducto: true },
            });
            const idsActuales = asignadosActuales.map((fila) => fila.idProducto);

            const idsAgregados = idsNuevos.filter((id) => !idsActuales.includes(id));
            const idsQuitados = idsActuales.filter((id) => !idsNuevos.includes(id));

            // Los que se agregan tienen que existir y estar disponibles. Los que ya estaban
            // no se revalidan: un producto descontinuado después puede seguir en la lista.
            if (idsAgregados.length > 0) {
                const productos = await tx.producto.findMany({
                    where: { id: { in: idsAgregados } },
                    select: { id: true, nombre: true, estado: true },
                });
                if (productos.length !== idsAgregados.length) {
                    throw new BadRequestException('Uno de los productos indicados no existe');
                }
                const descontinuados = productos.filter((producto) => producto.estado === 'Descontinuado');
                if (descontinuados.length > 0) {
                    throw new ConflictException(
                        `No se pueden agregar productos descontinuados: ${descontinuados.map((p) => p.nombre).join(', ')}`,
                    );
                }
            }

            // Un producto que ya se vendió en el buffet de este evento no se puede sacar de la lista
            if (idsQuitados.length > 0) {
                const vendidos = await tx.detalleVentaBuffet.findMany({
                    where: { idProducto: { in: idsQuitados }, ventaBuffet: { jornada: { idEvento } } },
                    select: { producto: { select: { nombre: true } } },
                    distinct: ['idProducto'],
                });
                if (vendidos.length > 0) {
                    throw new ConflictException(
                        `No se pueden quitar productos que ya tienen ventas en este evento: ${vendidos.map((v) => v.producto.nombre).join(', ')}`,
                    );
                }
            }

            await tx.productoEvento.deleteMany({ where: { idEvento, idProducto: { in: idsQuitados } } });
            await tx.productoEvento.createMany({
                data: idsAgregados.map((idProducto) => ({ idProducto, idEvento })),
            });

            // Guardar la misma lista que ya estaba no cambia nada: no se registra
            if (idsAgregados.length === 0 && idsQuitados.length === 0) return;
            const nombres = async (ids: number[]) =>
                (await tx.producto.findMany({ where: { id: { in: ids } }, select: { nombre: true }, orderBy: { nombre: 'asc' } }))
                    .map((p) => p.nombre);
            await registrarAuditoria(tx, {
                codigo: 'productos.armarLista',
                descripcion: `Cambió la lista de productos del evento "${evento.nombre}". ` +
                    cambioDeLista('Productos', await nombres(idsQuitados), await nombres(idsAgregados)),
                tabla: 'Eventos',
                idRegistro: idEvento,
            });
        });

        return this.findByEvento(idEvento);
    }
}
