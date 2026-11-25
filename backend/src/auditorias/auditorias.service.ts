import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ACCIONES, MODULOS, codigosDelModulo, moduloDeAccion, nombreDeAccion, type CodigoAccion } from './acciones';
import { FiltrosAuditoriaDto, POR_PAGINA_AUDITORIA } from './dtos/filtros-auditoria.dto';

/*
    Solo consultas. Los registros se crean con registrarAuditoria (registrar.ts)
    adentro de la transacción de cada cambio, y no hay forma de editarlos ni
    borrarlos: una auditoría que se puede modificar no prueba nada.
*/

// Un día "AAAA-MM-DD" en hora argentina: 00:00 de Argentina son las 03:00 UTC
const inicioDelDia = (dia: string) => new Date(`${dia}T00:00:00-03:00`);
const HORA = 60 * 60 * 1000;

const USUARIO = { select: { id: true, usuario: true, nombre: true, eliminado: true } } as const;

@Injectable()
export class AuditoriasService {
    constructor(private prisma: PrismaService) {}

    // Le agrega a cada registro el nombre legible de la acción y su módulo
    private conNombres<T extends { codigo: string }>(fila: T) {
        return { ...fila, accion: nombreDeAccion(fila.codigo), modulo: moduloDeAccion(fila.codigo) };
    }

    async buscar(filtros: FiltrosAuditoriaDto) {
        const where: Prisma.AuditoriaWhereInput = {};

        if (filtros.idUsuario) where.idUsuario = filtros.idUsuario;
        if (filtros.modulo) where.codigo = { in: codigosDelModulo(filtros.modulo) };
        if (filtros.exito) where.exito = filtros.exito === 'si';

        if (filtros.desde || filtros.hasta) {
            const desde = filtros.desde ? inicioDelDia(filtros.desde) : undefined;
            // "hasta" incluye ese día entero: hasta el inicio del día siguiente
            const hasta = filtros.hasta ? new Date(inicioDelDia(filtros.hasta).getTime() + 24 * HORA) : undefined;
            if (desde && hasta && desde >= hasta) {
                throw new BadRequestException('La fecha "desde" no puede ser posterior a la fecha "hasta"');
            }
            where.fecha = { gte: desde, lt: hasta };
        }

        if (filtros.buscar) {
            const contiene = { contains: filtros.buscar, mode: 'insensitive' as const };
            where.OR = [
                { descripcion: contiene },
                { usuarioIngresado: contiene },
                { usuario: { usuario: contiene } },
                { usuario: { nombre: contiene } },
            ];
        }

        const pagina = filtros.pagina ?? 1;
        const [filas, total] = await Promise.all([
            this.prisma.auditoria.findMany({
                where,
                include: { usuario: USUARIO },
                orderBy: { id: 'desc' },
                skip: (pagina - 1) * POR_PAGINA_AUDITORIA,
                take: POR_PAGINA_AUDITORIA,
            }),
            this.prisma.auditoria.count({ where }),
        ]);

        return { items: filas.map((f) => this.conNombres(f)), total, pagina, porPagina: POR_PAGINA_AUDITORIA };
    }

    // Para los filtros de la pantalla: los usuarios que aparecen en la auditoría y las acciones por módulo
    async opciones() {
        const conRegistros = await this.prisma.auditoria.findMany({
            where: { idUsuario: { not: null } },
            distinct: ['idUsuario'],
            select: { idUsuario: true },
        });
        const usuarios = await this.prisma.usuario.findMany({
            where: { id: { in: conRegistros.map((r) => r.idUsuario as number) } },
            select: { id: true, usuario: true, nombre: true, eliminado: true },
            orderBy: { usuario: 'asc' },
        });
        const acciones = (Object.keys(ACCIONES) as CodigoAccion[]).map((codigo) => ({ codigo, ...ACCIONES[codigo] }));
        return { usuarios, modulos: MODULOS, acciones };
    }

    /*
        El panel de Seguridad: cuántos usuarios y perfiles hay, las alertas de
        las últimas 24 horas (logins fallidos y accesos denegados), la
        actividad de cada usuario en los últimos 7 días y los últimos fracasos.
    */
    async resumen() {
        const ahora = Date.now();
        const hace24h = new Date(ahora - 24 * HORA);
        const hace7dias = new Date(ahora - 7 * 24 * HORA);

        const [usuarios, usuariosActivos, perfiles, loginsFallidos, accesosDenegados, listaUsuarios, accionesPorUsuario, alertas] =
            await Promise.all([
                this.prisma.usuario.count({ where: { eliminado: false } }),
                this.prisma.usuario.count({ where: { eliminado: false, estado: 'Activo' } }),
                this.prisma.perfil.count(),
                this.prisma.auditoria.count({ where: { codigo: 'sesion.ingresoFallido', fecha: { gte: hace24h } } }),
                this.prisma.auditoria.count({ where: { codigo: 'acceso.denegado', fecha: { gte: hace24h } } }),
                this.prisma.usuario.findMany({
                    where: { eliminado: false },
                    select: { id: true, usuario: true, nombre: true, estado: true, ultimoAcceso: true },
                }),
                // Lo que hizo cada uno (sin contar los inicios de sesión ni los fracasos)
                this.prisma.auditoria.groupBy({
                    by: ['idUsuario'],
                    where: { fecha: { gte: hace7dias }, exito: true, codigo: { not: 'sesion.ingreso' } },
                    _count: true,
                }),
                this.prisma.auditoria.findMany({
                    where: { exito: false },
                    include: { usuario: USUARIO },
                    orderBy: { id: 'desc' },
                    take: 10,
                }),
            ]);

        const cantidadDe = new Map(accionesPorUsuario.map((a) => [a.idUsuario, a._count]));
        const actividad = listaUsuarios
            .map((u) => ({ ...u, acciones7dias: cantidadDe.get(u.id) ?? 0 }))
            // Primero los que más hicieron; entre los que no hicieron nada, el último que entró
            .sort((a, b) => b.acciones7dias - a.acciones7dias
                || (b.ultimoAcceso?.getTime() ?? 0) - (a.ultimoAcceso?.getTime() ?? 0));

        return {
            tarjetas: { usuarios, usuariosActivos, perfiles, alertas24h: loginsFallidos + accesosDenegados, loginsFallidos, accesosDenegados },
            actividad,
            alertas: alertas.map((a) => this.conNombres(a)),
        };
    }
}
