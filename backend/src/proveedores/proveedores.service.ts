import { Injectable, ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { CreateProveedorDto } from './dtos/create.proveedor.dto';
import { UpdateProveedorDto } from './dtos/update.proveedor.dto';
import { mismoNombre } from '../utils/texto';
import { bloquear, bloquearFinanzas } from '../utils/bloqueo';
import { cambioDeLista, describirCambios, detalleEdicion, registrarAuditoria, simple } from '../auditorias/registrar';

// Los datos de un proveedor (o de una fuente) que se muestran en la auditoría al editarlo
export const CAMPOS_CONTACTO = { nombre: 'Nombre', email: 'Email', telefono: 'Teléfono', estado: ['Estado', simple] } as const;

@Injectable()
export class ProveedoresService {
    constructor(private prisma: PrismaService) {}

    /*
        La tabla del frontend necesita mostrar los rubros de cada proveedor, así
        que los traemos con include en la misma consulta (una sola ida a la base)
        y después aplanamos el resultado.

        Prisma devuelve rubros: [{ idProveedor, idRubro, rubro: {...} }] porque
        pasa por la tabla intermedia. El .map lo convierte en rubros: [{...}]
        para que el frontend reciba algo cómodo: proveedor.rubros[0].nombre.
    */
    async findAll() {
        const proveedores = await this.prisma.proveedor.findMany({
            orderBy: { nombre: 'asc' },
            include: { rubros: { include: { rubro: true } } },
        });

        return proveedores.map(({ rubros, ...proveedor }) => ({
            ...proveedor,
            rubros: rubros.map((fila) => fila.rubro),
        }));
    }

    async findOne(id: number, db: Prisma.TransactionClient = this.prisma) {
        const proveedor = await db.proveedor.findUnique({
            where: { id },
            include: { rubros: { include: { rubro: true } } },
        });

        if (!proveedor) return null;

        const { rubros, ...datosProveedor } = proveedor;
        return { ...datosProveedor, rubros: rubros.map((fila) => fila.rubro) };
    }

    // Proveedor.nombre tampoco es @unique, mismo criterio que en rubros.
    private async validarNombreDisponible(nombre: string, idIgnorado?: number, db: Prisma.TransactionClient = this.prisma) {
        const otros = await db.proveedor.findMany({
            where: { id: idIgnorado ? { not: idIgnorado } : undefined },
            select: { nombre: true },
        });

        if (otros.some((otro) => mismoNombre(otro.nombre, nombre))) {
            throw new ConflictException('Ya existe un proveedor con ese nombre');
        }
    }

    // A un proveedor se le paga: no puede estar en un rubro que solo es de ingreso.
    private async validarTiposRubros(db: Prisma.TransactionClient, idsRubros: number[]) {
        const rubrosInvalidos = await db.rubro.findMany({
            where: { id: { in: idsRubros }, tipo: 'Ingreso' },
            select: { nombre: true },
        });

        if (rubrosInvalidos.length > 0) {
            throw new BadRequestException(
                `Un proveedor solo puede tener rubros de tipo Gasto o Mixto. No corresponde: ${rubrosInvalidos.map((r) => r.nombre).join(', ')}`,
            );
        }
    }

    /*
        No se le puede sacar a un proveedor un rubro donde ya tiene gastos
        registrados: esos gastos quedarían en un rubro donde "no trabaja".
        Agregar rubros nuevos no tiene restricción.
    */
    private async validarRubrosQuitados(db: Prisma.TransactionClient, idProveedor: number, quitados: { id: number; nombre: string }[]) {
        if (quitados.length === 0) return;
        const conGastos = await db.movimientoFinanciero.groupBy({
            by: ['idRubro'],
            where: { idProveedor, idRubro: { in: quitados.map((r) => r.id) } },
        });
        if (conGastos.length > 0) {
            const nombres = quitados.filter((r) => conGastos.some((g) => g.idRubro === r.id)).map((r) => r.nombre);
            throw new ConflictException(
                nombres.length === 1
                    ? `No se puede quitar el rubro ${nombres[0]}: el proveedor tiene gastos registrados en él`
                    : `No se pueden quitar los rubros ${nombres.join(', ')}: el proveedor tiene gastos registrados en ellos`,
            );
        }
    }

    // Traduce los errores de Prisma que sí dependen de constraints de la base.
    private manejarErrorPrisma(err: unknown): never {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            throw new ConflictException('Ya existe un proveedor con ese email');
        }
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
            throw new BadRequestException('Uno de los rubros indicados no existe');
        }
        throw err;
    }

    async create(data: CreateProveedorDto) {
        const { idsRubros, estado, ...datosProveedor } = data;

        /*
            Transacción: el proveedor y sus rubros se guardan como un todo o nada.
            Si falla el createMany de rubros, el proveedor tampoco queda creado.
            El nombre se revisa adentro, con candado: dos altas al mismo tiempo
            no pueden crear el mismo proveedor (ver utils/bloqueo.ts).
        */
        try {
            return await this.prisma.$transaction(async (tx) => {
                // Primero el de finanzas: los rubros no pueden cambiar mientras se revisan y se asocian
                await bloquearFinanzas(tx);
                await this.validarTiposRubros(tx, idsRubros);
                await bloquear(tx, 'proveedores');
                await this.validarNombreDisponible(data.nombre, undefined, tx);
                const proveedor = await tx.proveedor.create({
                    data: { ...datosProveedor, estado: estado ?? 'Activo' },
                });

                await tx.proveedorRubro.createMany({
                    data: idsRubros.map((idRubro) => ({ idProveedor: proveedor.id, idRubro })),
                });

                const rubros = await tx.rubro.findMany({ where: { id: { in: idsRubros } }, select: { nombre: true } });
                await registrarAuditoria(tx, {
                    codigo: 'proveedores.crear',
                    descripcion: `Creó el proveedor "${proveedor.nombre}" (rubros: ${rubros.map((r) => r.nombre).join(', ')})`,
                    tabla: 'Proveedores',
                    idRegistro: proveedor.id,
                });
                return proveedor;
            });
        } catch (err) {
            this.manejarErrorPrisma(err);
        }
    }

    async update(id: number, data: UpdateProveedorDto) {
        const { idsRubros, ...datosProveedor } = data;

        try {
            return await this.prisma.$transaction(async (tx) => {
                // Revisar y guardar van juntos: nadie registra un movimiento ni cambia un rubro en el medio
                await bloquearFinanzas(tx);
                const proveedor = await this.findOne(id, tx);
                if (!proveedor) {
                    throw new NotFoundException('No existe el proveedor que intentás editar');
                }
                if (idsRubros) {
                    await this.validarTiposRubros(tx, idsRubros);
                    await this.validarRubrosQuitados(tx, id, proveedor.rubros.filter((r) => !idsRubros.includes(r.id)));
                }
                if (data.nombre) {
                    await bloquear(tx, 'proveedores');
                    await this.validarNombreDisponible(data.nombre, id, tx);
                }
                const actualizado = await tx.proveedor.update({ where: { id }, data: datosProveedor });

                // Solo tocamos los rubros si el body los trajo (igual que los permisos de un perfil)
                if (idsRubros) {
                    await tx.proveedorRubro.deleteMany({ where: { idProveedor: id } });
                    await tx.proveedorRubro.createMany({
                        data: idsRubros.map((idRubro) => ({ idProveedor: id, idRubro })),
                    });
                }

                const cambios = describirCambios(proveedor, datosProveedor, CAMPOS_CONTACTO);
                if (idsRubros) {
                    const nuevos = await tx.rubro.findMany({ where: { id: { in: idsRubros } }, select: { nombre: true } });
                    const cambio = cambioDeLista('Rubros', proveedor.rubros.map((r) => r.nombre), nuevos.map((r) => r.nombre));
                    if (cambio) cambios.push(cambio);
                }
                await registrarAuditoria(tx, {
                    codigo: 'proveedores.editar',
                    descripcion: detalleEdicion(`el proveedor "${proveedor.nombre}"`, cambios),
                    tabla: 'Proveedores',
                    idRegistro: id,
                });
                return actualizado;
            });
        } catch (err) {
            this.manejarErrorPrisma(err);
        }
    }

    async remove(id: number) {
        return this.prisma.$transaction(async (tx) => {
            // Si dos lo borran a la vez, el segundo espera y ya no lo encuentra
            await bloquearFinanzas(tx);
            const proveedor = await this.findOne(id, tx);
            if (!proveedor) {
                throw new NotFoundException('No existe el proveedor que intentás eliminar');
            }

            // Si ya se le cargó plata no se borra: sería borrar historia contable.
            if ((await tx.movimientoFinanciero.count({ where: { idProveedor: id } })) !== 0) {
                throw new ConflictException(
                    'No se puede eliminar: el proveedor tiene movimientos financieros registrados. Bloquealo en vez de eliminarlo',
                );
            }

            // Primero las filas de la tabla intermedia, si no la FK no deja borrar.
            await tx.proveedorRubro.deleteMany({ where: { idProveedor: id } });
            const eliminado = await tx.proveedor.delete({ where: { id } });
            await registrarAuditoria(tx, {
                codigo: 'proveedores.eliminar',
                descripcion: `Eliminó el proveedor "${proveedor.nombre}"`,
                tabla: 'Proveedores',
                idRegistro: id,
            });
            return eliminado;
        });
    }
}
