import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { tienePerfilAdministrador } from './administradores';
import { bloquear } from '../../utils/bloqueo';

type Db = Prisma.TransactionClient;

/*
    Todo cambio de qué permisos tiene alguien (crear un usuario con perfiles,
    cambiárselos o cambiar los permisos de un perfil) pide este candado antes
    de revisar las reglas de abajo, en la misma transacción que guarda. Sin
    él, asignar un perfil y editarlo al mismo tiempo pasaban los dos la
    revisión (ninguno veía lo del otro) y el usuario quedaba con todos los
    permisos. Ver utils/bloqueo.ts.

    Si la transacción también pide otro candado ("administradores" o
    "perfiles"), ese va primero y este después, siempre en ese orden: así dos
    pedidos no pueden quedar esperándose uno al otro.
*/
export const bloquearPermisos = (tx: Db) => bloquear(tx, 'permisos');

/*
    Los permisos de un usuario: la unión de los de todos sus perfiles. Con el
    perfil Administrador son todos los del sistema, incluidos los que se
    agreguen después (no depende de que el perfil tenga cargada cada fila).
*/
export const permisosDelUsuario = async (db: Db, idUsuario: number): Promise<Set<string>> => {
    const esAdministrador = await db.usuarioPerfil.count({
        where: { idUsuario, perfil: { esAdministrador: true } },
    });
    if (esAdministrador > 0) {
        return new Set((await db.permiso.findMany({ select: { codigo: true } })).map((p) => p.codigo));
    }
    const filas = await db.usuarioPerfil.findMany({
        where: { idUsuario },
        select: { perfil: { select: { permisos: { select: { permiso: { select: { codigo: true } } } } } } },
    });
    return new Set(filas.flatMap((f) => f.perfil.permisos.map((p) => p.permiso.codigo)));
};

/*
    "No podés dar más de lo que tenés" (principio de mínimo privilegio): quien
    asigna o quita un perfil tiene que tener todos los permisos de ese perfil.
    Si no, alguien con permiso para editar usuarios podría darse a sí mismo
    (o a una cuenta que maneja) un perfil con más poder que el suyo. Quitar
    sigue la misma regla: así nadie deja sin acceso a otro usando un perfil
    que no le corresponde.

    Solo se revisan los perfiles que CAMBIAN (los que se agregan o se quitan):
    editar el nombre o la contraseña de alguien no falla porque ese alguien
    tenga un perfil más alto.

    El perfil Administrador es la excepción: solo lo asigna o lo quita un
    administrador. Tener todos sus permisos no alcanza (se pueden juntar
    sumando varios perfiles), porque serlo da algo más que permisos: poder
    editar y eliminar a otros administradores.
*/
export const validarPerfilesQueCambian = async (
    db: Db,
    idUsuarioActual: number,
    cambios: { agregados: number[]; quitados: number[] },
) => {
    const ids = [...new Set([...cambios.agregados, ...cambios.quitados])];
    if (ids.length === 0) return;

    const propios = await permisosDelUsuario(db, idUsuarioActual);
    const perfiles = await db.perfil.findMany({
        where: { id: { in: ids } },
        select: { id: true, nombre: true, esAdministrador: true, permisos: { select: { permiso: { select: { codigo: true } } } } },
    });

    for (const perfil of perfiles) {
        const accion = cambios.agregados.includes(perfil.id) ? 'asignar' : 'quitar';
        if (perfil.esAdministrador) {
            if (!(await tienePerfilAdministrador(db, idUsuarioActual))) {
                throw new ForbiddenException(`Solo un administrador puede ${accion} el perfil «${perfil.nombre}»`);
            }
            continue;
        }
        const faltan = perfil.permisos.map((p) => p.permiso.codigo).filter((codigo) => !propios.has(codigo));
        if (faltan.length > 0) {
            throw new ForbiddenException(
                `No podés ${accion} el perfil «${perfil.nombre}»: incluye permisos que vos no tenés (${resumir(faltan)})`,
            );
        }
    }
};

/*
    Solo el perfil Administrador puede dar todos los permisos: ni un perfil
    común, ni varios sumados. Si no, habría administradores "de hecho", sin las
    protecciones del perfil (quién lo asigna, quién los edita, que quede al
    menos uno).

    ¿Estos permisos son TODOS los del sistema? El Set cuenta una sola vez el
    permiso que está repetido en dos perfiles; every pide que no falte ninguno.
*/
export const sonTodosLosPermisos = async (db: Db, idsPermisos: number[]) => {
    const juntos = new Set(idsPermisos);
    const todos = await db.permiso.findMany({ select: { id: true } });
    return todos.every((permiso) => juntos.has(permiso.id));
};

// Los permisos de varios perfiles juntos (con repetidos: sonTodosLosPermisos los cuenta una vez)
const permisosDePerfiles = async (db: Db, idsPerfiles: number[]) =>
    (await db.permisoPerfil.findMany({ where: { idPerfil: { in: idsPerfiles } }, select: { idPermiso: true } }))
        .map((fila) => fila.idPermiso);

// Al crear o editar un usuario: los perfiles elegidos no pueden sumar todos los permisos (salvo que esté el Administrador)
export const validarQueNoSumenTodosLosPermisos = async (db: Db, idsPerfiles: number[]) => {
    const incluyeAdministrador = (await db.perfil.count({ where: { id: { in: idsPerfiles }, esAdministrador: true } })) > 0;
    if (incluyeAdministrador) return;
    if (await sonTodosLosPermisos(db, await permisosDePerfiles(db, idsPerfiles))) {
        throw new ConflictException(
            'Esos perfiles juntos tienen todos los permisos: para eso está el perfil Administrador',
        );
    }
};

/*
    Al cambiar los permisos de un perfil: ningún usuario que lo tenga puede
    pasar a juntar todos sumándolo a sus otros perfiles. Sin esto se llegaría
    por la otra puerta: primero se asignan los perfiles y después se les
    agrega el permiso que faltaba.
*/
export const validarQueNadieJunteTodosLosPermisos = async (db: Db, idPerfil: number, idsPermisos: number[]) => {
    const usuarios = await db.usuario.findMany({
        where: {
            eliminado: false,
            perfiles: { some: { idPerfil } },
            NOT: { perfiles: { some: { perfil: { esAdministrador: true } } } },
        },
        select: { usuario: true, perfiles: { select: { idPerfil: true } } },
    });
    for (const u of usuarios) {
        const otros = u.perfiles.map((p) => p.idPerfil).filter((id) => id !== idPerfil);
        if (await sonTodosLosPermisos(db, [...idsPermisos, ...(await permisosDePerfiles(db, otros))])) {
            throw new ConflictException(
                `No se puede guardar: el usuario ${u.usuario} juntaría todos los permisos sumando sus perfiles. Para eso está el perfil Administrador`,
            );
        }
    }
};

// Hasta 5 códigos y "y N más": un perfil grande no arma un mensaje interminable
const resumir = (codigos: string[]) =>
    codigos.slice(0, 5).join(', ') + (codigos.length > 5 ? ` y ${codigos.length - 5} más` : '');
