import { Injectable, ConflictException, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {  Prisma } from '@prisma/client';
import { CreateUsuarioDto } from './dtos/create.usuario.dto';
import { UpdateUsuarioDto } from './dtos/update.usuario.dto';
import * as bcrypt from 'bcrypt'
import { administradorActivo, tienePerfilAdministrador, bloquearAdministradores, exigirAdministradorParaBorrar, exigirAdministradorParaEditar, exigirOtroAdministrador } from './utils/administradores';
import { bloquearPermisos, permisosDelUsuario, validarPerfilesQueCambian, validarQueNoSumenTodosLosPermisos } from './utils/delegacion';
import { cambioDeLista, describirCambios, detalleEdicion, registrarAuditoria, simple } from '../auditorias/registrar';



@Injectable()
export class UsuariosService {
    constructor(private prisma: PrismaService) {}

    findAll() {
        return this.prisma.usuario.findMany({
            where: { eliminado: false },
            omit: { password: true},
            include: { perfiles: { select: { 
                idPerfil: true, 
                perfil: { select: { nombre: true, esAdministrador: true } }
             } } },
        });
    }

    findOne(id: number) {
        return this.prisma.usuario.findUnique({ where: { id, eliminado: false  } });
    }

    findByUser(usuario: string) {
    return this.prisma.usuario.findUnique({
        where: { usuario: usuario.trim().toLowerCase(), eliminado: false }
    })
    }

    // Los permisos del usuario (con el perfil Administrador, todos): ver permisosDelUsuario
    async getPermissionsUser(id: number): Promise<string[]> {
        return [...(await permisosDelUsuario(this.prisma, id))];
    }

    // Si tiene el perfil Administrador (hay reglas que solo él puede saltear)
    esAdministrador(id: number) {
        return tienePerfilAdministrador(this.prisma, id);
    }

    /*
        Un nombre de usuario no se reutiliza, ni siquiera el de un usuario
        eliminado: el borrado es lógico y sus ventas, accesos y rendiciones
        siguen apuntando a él. Si otro usara el mismo nombre, en la historia no
        se sabría quién fue quién.
    */
    private async validarNombreDeUsuarioLibre(usuario: string, idIgnorado?: number) {
        const existente = await this.prisma.usuario.findUnique({ where: { usuario }, select: { id: true, eliminado: true } });
        if (!existente || existente.id === idIgnorado) return;
        throw new ConflictException(
            existente.eliminado
                ? 'Ese nombre de usuario perteneció a un usuario eliminado: elegí otro'
                : 'Ese nombre de usuario ya existe',
        );
    }

    // idUsuarioActual: quien crea. Solo puede dar perfiles cuyos permisos ya tiene
    async createUser(data: CreateUsuarioDto, idUsuarioActual: number) {
        const { idPerfiles, password, ...resto } = data
        await this.validarNombreDeUsuarioLibre(data.usuario);
        // El hash tarda: se calcula antes de la transacción, para no tener el candado tomado mientras tanto
        const hashPassword = await bcrypt.hash(password, 10)

        try {
            return await this.prisma.$transaction(async (tx) => {
                // Las reglas de perfiles se revisan con el candado puesto, junto con el guardado (ver delegacion.ts)
                await bloquearPermisos(tx);
                await validarPerfilesQueCambian(tx, idUsuarioActual, { agregados: idPerfiles ?? [], quitados: [] });
                await validarQueNoSumenTodosLosPermisos(tx, idPerfiles ?? []);

                const usuario = await tx.usuario.create({
                    data: {
                        ...resto,
                        password: hashPassword,
                        perfiles: idPerfiles?.length  ? { create: idPerfiles.map((id) => ({ idPerfil: id })) } : undefined
                    }
                });
                const perfiles = await this.nombresDePerfiles(tx, idPerfiles ?? []);
                await registrarAuditoria(tx, {
                    codigo: 'usuarios.crear',
                    descripcion: `Creó el usuario ${usuario.usuario} (${usuario.nombre})` +
                        (perfiles.length ? ` con los perfiles ${perfiles.map((p) => `"${p}"`).join(', ')}` : ' sin perfiles'),
                    tabla: 'Usuarios',
                    idRegistro: usuario.id,
                });
                return usuario;
            });
        } catch (error) {
            this.handlePrismaError(error);
        }
    }

    // idUsuarioActual: quien edita. Solo puede agregar o quitar perfiles cuyos permisos ya tiene
    async updateUser(id: number, data: UpdateUsuarioDto, idUsuarioActual: number) {
        const { idPerfiles, password, ...resto } = data
        // El hash tarda: se calcula antes de la transacción, para no tener el candado tomado mientras tanto
        const hashPassword = password ? await bcrypt.hash(password, 10) : undefined;

        try {
            return await this.prisma.$transaction(async (tx) => {
                // Primero el candado: el control del último administrador y el guardado van juntos (ver administradores.ts)
                await bloquearAdministradores(tx);

                const actual = await tx.usuario.findUnique({ where: { id }, include: { perfiles: { include: { perfil: true } } } });
                // Un usuario eliminado ya no existe para el sistema: no se edita
                if (!actual || actual.eliminado) {
                    throw new NotFoundException('Usuario no encontrado');
                }
                // A un administrador solo lo edita otro administrador (ver administradores.ts)
                await exigirAdministradorParaEditar(tx, idUsuarioActual, id);
                if (data.usuario) {
                    await this.validarNombreDeUsuarioLibre(data.usuario, id);
                }
                // Solo se revisan los perfiles que cambian: los que ya tenía y siguen no se juzgan de nuevo
                if (idPerfiles !== undefined) {
                    // Que nadie cambie esos perfiles entre esta revisión y el guardado (ver delegacion.ts)
                    await bloquearPermisos(tx);
                    const anteriores = actual.perfiles.map((up) => up.idPerfil);
                    await validarPerfilesQueCambian(tx, idUsuarioActual, {
                        agregados: idPerfiles.filter((idPerfil) => !anteriores.includes(idPerfil)),
                        quitados: anteriores.filter((idPerfil) => !idPerfiles.includes(idPerfil)),
                    });
                    await validarQueNoSumenTodosLosPermisos(tx, idPerfiles);
                }
                /*
                    Si el cambio le saca al usuario la condición de administrador
                    activo (lo bloquea, lo desactiva o le quita el perfil), tiene que
                    quedar otro administrador.
                */
                const eraAdministrador = (await tx.usuario.count({ where: { ...administradorActivo(), id } })) > 0;
                if (eraAdministrador) {
                    const idsAdministrador = (await tx.perfil.findMany({ where: { esAdministrador: true }, select: { id: true } })).map((p) => p.id);
                    const perfilesFinales = idPerfiles ?? actual.perfiles.map((up) => up.idPerfil);
                    const sigueAdministrador =
                        (data.estado ?? actual.estado) === 'Activo' && perfilesFinales.some((idPerfil) => idsAdministrador.includes(idPerfil));
                    if (!sigueAdministrador) {
                        await exigirOtroAdministrador(tx, id);
                    }
                }

                const actualizado = await tx.usuario.update({
                    where: { id },
                    data: {
                        ...resto,
                        password: hashPassword,
                        perfiles: idPerfiles === undefined
                            ? undefined
                            : {
                                deleteMany: {},   // borra todas las filas de este usuario
                                create: idPerfiles.map((idPerfil) => ({ idPerfil })),
                            },
                    },
                });

                // Qué cambió. La contraseña nunca se escribe en la auditoría: solo que se cambió
                const cambios = describirCambios(actual, resto, { usuario: 'Usuario', nombre: 'Nombre', estado: ['Estado', simple] });
                if (password) cambios.push('cambió la contraseña');
                if (idPerfiles !== undefined) {
                    const cambio = cambioDeLista('Perfiles', actual.perfiles.map((up) => up.perfil.nombre), await this.nombresDePerfiles(tx, idPerfiles));
                    if (cambio) cambios.push(cambio);
                }
                await registrarAuditoria(tx, {
                    codigo: 'usuarios.editar',
                    descripcion: detalleEdicion(`el usuario ${actual.usuario}`, cambios),
                    tabla: 'Usuarios',
                    idRegistro: id,
                });
                return actualizado;
            });
        } catch (error) {
            this.handlePrismaError(error);
        }
    }

    private handlePrismaError(error: unknown): never {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === 'P2002') {
                throw new ConflictException('Ese nombre de usuario ya existe');
            }
            if (error.code === 'P2003') {
                throw new BadRequestException('Alguno de los perfiles indicados no existe');
            }
            if (error.code === 'P2025') {
                throw new NotFoundException('Usuario no encontrado');
            }
        }
        throw error;
    }

    // Nadie se borra a sí mismo, y no se puede borrar al último administrador activo
    async remove(id: number, idUsuarioActual: number) {
        if (id === idUsuarioActual) {
            throw new ConflictException('No podés eliminar tu propio usuario');
        }
        return this.prisma.$transaction(async (tx) => {
            // Dos borrados de administradores al mismo tiempo: el segundo espera y cuenta después (ver administradores.ts)
            await bloquearAdministradores(tx);

            const usuario = await tx.usuario.findUnique({ where: { id } });
            // Ya eliminado cuenta como inexistente: no se "borra" dos veces
            if (!usuario || usuario.eliminado) {
                throw new NotFoundException('Usuario no encontrado');
            }
            await exigirAdministradorParaBorrar(tx, idUsuarioActual, id);
            const esAdministrador = await tx.usuario.count({ where: { ...administradorActivo(), id } });
            if (esAdministrador > 0) {
                await exigirOtroAdministrador(tx, id);
            }
            /*
                Un usuario eliminado queda sin perfiles: así no quedan vínculos
                que la pantalla no muestra y que impedirían borrar un perfil
                que ya nadie usa. Cuáles tenía queda escrito en la auditoría.
                (Va después de los controles de administrador, que los miran.)
            */
            const perfiles = (await tx.usuarioPerfil.findMany({ where: { idUsuario: id }, select: { perfil: { select: { nombre: true } } } }))
                .map((up) => `"${up.perfil.nombre}"`);
            await tx.usuarioPerfil.deleteMany({ where: { idUsuario: id } });
            const eliminado = await tx.usuario.update({
                where: { id },
                data: { eliminado: true },
            });
            const detalleDePerfiles =
                perfiles.length === 0 ? 'No tenía perfiles'
                : `Tenía ${perfiles.length === 1 ? 'el perfil' : 'los perfiles'} ${perfiles.join(', ')}`;
            await registrarAuditoria(tx, {
                codigo: 'usuarios.eliminar',
                descripcion: `Eliminó el usuario ${usuario.usuario} (${usuario.nombre}). ${detalleDePerfiles}`,
                tabla: 'Usuarios',
                idRegistro: id,
            });
            return eliminado;
        });
    }

    private async nombresDePerfiles(db: Prisma.TransactionClient, ids: number[]) {
        if (ids.length === 0) return [];
        return (await db.perfil.findMany({ where: { id: { in: ids } }, select: { nombre: true } })).map((p) => p.nombre);
    }
}
