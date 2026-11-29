import { Injectable, ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { CreateFuenteDto } from './dtos/create.fuente.dto';
import { UpdateFuenteDto } from './dtos/update.fuente.dto';
import { mismoNombre } from '../utils/texto';
import { bloquear, bloquearFinanzas } from '../utils/bloqueo';
import { cambioDeLista, describirCambios, detalleEdicion, registrarAuditoria } from '../auditorias/registrar';
import { CAMPOS_CONTACTO } from '../proveedores/proveedores.service';

/*
    Espejo de ProveedoresService, del lado de los ingresos: una fuente es quien
    le paga al evento (sponsor, puestero, organismo que da un subsidio).
*/
@Injectable()
export class FuentesIngresoService {
    constructor(private prisma: PrismaService) {}

    async findAll() {
        const fuentes = await this.prisma.fuenteIngreso.findMany({
            orderBy: { nombre: 'asc' },
            include: { rubros: { include: { rubro: true } } },
        });

        return fuentes.map(({ rubros, ...fuente }) => ({
            ...fuente,
            rubros: rubros.map((fila) => fila.rubro),
        }));
    }

    async findOne(id: number, db: Prisma.TransactionClient = this.prisma) {
        const fuente = await db.fuenteIngreso.findUnique({
            where: { id },
            include: { rubros: { include: { rubro: true } } },
        });

        if (!fuente) return null;

        const { rubros, ...datosFuente } = fuente;
        return { ...datosFuente, rubros: rubros.map((fila) => fila.rubro) };
    }

    private async validarNombreDisponible(nombre: string, idIgnorado?: number, db: Prisma.TransactionClient = this.prisma) {
        const otros = await db.fuenteIngreso.findMany({
            where: { id: idIgnorado ? { not: idIgnorado } : undefined },
            select: { nombre: true },
        });

        if (otros.some((otro) => mismoNombre(otro.nombre, nombre))) {
            throw new ConflictException('Ya existe una fuente de ingreso con ese nombre');
        }
    }

    // Una fuente le paga al evento: no puede estar en un rubro que solo es de gasto.
    private async validarTiposRubros(db: Prisma.TransactionClient, idsRubros: number[]) {
        const rubrosInvalidos = await db.rubro.findMany({
            where: { id: { in: idsRubros }, tipo: 'Gasto' },
            select: { nombre: true },
        });

        if (rubrosInvalidos.length > 0) {
            throw new BadRequestException(
                `Una fuente de ingreso solo puede tener rubros de tipo Ingreso o Mixto. No corresponde: ${rubrosInvalidos.map((r) => r.nombre).join(', ')}`,
            );
        }
    }

    // Igual que en proveedores: no se saca un rubro donde la fuente ya tiene ingresos registrados
    private async validarRubrosQuitados(db: Prisma.TransactionClient, idFuente: number, quitados: { id: number; nombre: string }[]) {
        if (quitados.length === 0) return;
        const conIngresos = await db.movimientoFinanciero.groupBy({
            by: ['idRubro'],
            where: { idFuente, idRubro: { in: quitados.map((r) => r.id) } },
        });
        if (conIngresos.length > 0) {
            const nombres = quitados.filter((r) => conIngresos.some((g) => g.idRubro === r.id)).map((r) => r.nombre);
            throw new ConflictException(
                nombres.length === 1
                    ? `No se puede quitar el rubro ${nombres[0]}: la fuente tiene ingresos registrados en él`
                    : `No se pueden quitar los rubros ${nombres.join(', ')}: la fuente tiene ingresos registrados en ellos`,
            );
        }
    }

    private manejarErrorPrisma(err: unknown): never {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            throw new ConflictException('Ya existe una fuente de ingreso con ese email');
        }
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
            throw new BadRequestException('Uno de los rubros indicados no existe');
        }
        throw err;
    }

    async create(data: CreateFuenteDto) {
        const { idsRubros, estado, ...datosFuente } = data;

        try {
            return await this.prisma.$transaction(async (tx) => {
                // Revisar el nombre y guardar van juntos, con candado (ver utils/bloqueo.ts)
                // Primero el de finanzas: los rubros no pueden cambiar mientras se revisan y se asocian
                await bloquearFinanzas(tx);
                await this.validarTiposRubros(tx, idsRubros);
                await bloquear(tx, 'fuentes-ingreso');
                await this.validarNombreDisponible(data.nombre, undefined, tx);
                const fuente = await tx.fuenteIngreso.create({
                    data: { ...datosFuente, estado: estado ?? 'Activo' },
                });

                await tx.fuenteIngresoRubro.createMany({
                    data: idsRubros.map((idRubro) => ({ idFuente: fuente.id, idRubro })),
                });

                const rubros = await tx.rubro.findMany({ where: { id: { in: idsRubros } }, select: { nombre: true } });
                await registrarAuditoria(tx, {
                    codigo: 'fuentes.crear',
                    descripcion: `Creó la fuente de ingreso "${fuente.nombre}" (rubros: ${rubros.map((r) => r.nombre).join(', ')})`,
                    tabla: 'FuentesIngreso',
                    idRegistro: fuente.id,
                });
                return fuente;
            });
        } catch (err) {
            this.manejarErrorPrisma(err);
        }
    }

    async update(id: number, data: UpdateFuenteDto) {
        const { idsRubros, ...datosFuente } = data;

        try {
            return await this.prisma.$transaction(async (tx) => {
                // Revisar y guardar van juntos: nadie registra un movimiento ni cambia un rubro en el medio
                await bloquearFinanzas(tx);
                const fuente = await this.findOne(id, tx);
                if (!fuente) {
                    throw new NotFoundException('No existe la fuente de ingreso que intentás editar');
                }
                if (idsRubros) {
                    await this.validarTiposRubros(tx, idsRubros);
                    await this.validarRubrosQuitados(tx, id, fuente.rubros.filter((r) => !idsRubros.includes(r.id)));
                }
                if (data.nombre) {
                    await bloquear(tx, 'fuentes-ingreso');
                    await this.validarNombreDisponible(data.nombre, id, tx);
                }
                const actualizada = await tx.fuenteIngreso.update({ where: { id }, data: datosFuente });

                if (idsRubros) {
                    await tx.fuenteIngresoRubro.deleteMany({ where: { idFuente: id } });
                    await tx.fuenteIngresoRubro.createMany({
                        data: idsRubros.map((idRubro) => ({ idFuente: id, idRubro })),
                    });
                }

                const cambios = describirCambios(fuente, datosFuente, CAMPOS_CONTACTO);
                if (idsRubros) {
                    const nuevos = await tx.rubro.findMany({ where: { id: { in: idsRubros } }, select: { nombre: true } });
                    const cambio = cambioDeLista('Rubros', fuente.rubros.map((r) => r.nombre), nuevos.map((r) => r.nombre));
                    if (cambio) cambios.push(cambio);
                }
                await registrarAuditoria(tx, {
                    codigo: 'fuentes.editar',
                    descripcion: detalleEdicion(`la fuente de ingreso "${fuente.nombre}"`, cambios),
                    tabla: 'FuentesIngreso',
                    idRegistro: id,
                });
                return actualizada;
            });
        } catch (err) {
            this.manejarErrorPrisma(err);
        }
    }

    async remove(id: number) {
        return this.prisma.$transaction(async (tx) => {
            // Si dos lo borran a la vez, el segundo espera y ya no lo encuentra
            await bloquearFinanzas(tx);
            const fuente = await this.findOne(id, tx);
            if (!fuente) {
                throw new NotFoundException('No existe la fuente de ingreso que intentás eliminar');
            }

            if ((await tx.movimientoFinanciero.count({ where: { idFuente: id } })) !== 0) {
                throw new ConflictException(
                    'No se puede eliminar: la fuente tiene ingresos registrados. Bloqueala en vez de eliminarla',
                );
            }

            // Primero las filas de la tabla intermedia, si no la FK no deja borrar.
            await tx.fuenteIngresoRubro.deleteMany({ where: { idFuente: id } });
            const eliminada = await tx.fuenteIngreso.delete({ where: { id } });
            await registrarAuditoria(tx, {
                codigo: 'fuentes.eliminar',
                descripcion: `Eliminó la fuente de ingreso "${fuente.nombre}"`,
                tabla: 'FuentesIngreso',
                idRegistro: id,
            });
            return eliminada;
        });
    }
}
