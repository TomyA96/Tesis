import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { bloquear } from '../../utils/bloqueo';

type Db = Prisma.TransactionClient;

/*
    Todo cambio que puede dejar a un usuario sin ser administrador (borrarlo,
    bloquearlo, desactivarlo, quitarle el perfil) pide este candado al empezar
    su transacción. Así dos de esos cambios al mismo tiempo no pueden contar
    "queda otro administrador" a la vez y dejar el sistema sin ninguno: el
    segundo espera y cuenta después de que el primero guardó. Ver utils/bloqueo.ts.
*/
export const bloquearAdministradores = (tx: Db) => bloquear(tx, 'administradores');

/*
    Reglas del perfil Administrador (Perfil.esAdministrador): es un perfil del
    sistema, tiene siempre todos los permisos y tiene que quedar al menos un
    usuario activo con él. Si no, nadie podría administrar el sistema.
*/

// Un usuario cuenta como administrador si no está borrado, está Activo y tiene el perfil
export const administradorActivo = (excluirIdUsuario?: number): Prisma.UsuarioWhereInput => ({
    eliminado: false,
    estado: 'Activo',
    perfiles: { some: { perfil: { esAdministrador: true } } },
    id: excluirIdUsuario === undefined ? undefined : { not: excluirIdUsuario },
});

// Tiene el perfil Administrador, esté activo o no (un admin bloqueado sigue siendo admin para quién lo puede tocar)
export const tienePerfilAdministrador = async (db: Db, idUsuario: number) =>
    (await db.usuarioPerfil.count({ where: { idUsuario, perfil: { esAdministrador: true } } })) > 0;

/*
    A un administrador solo lo edita otro administrador (o él mismo, que lo
    es). Sin esto, quien tiene usuarios.editar podía cambiarle la contraseña
    o el nombre de usuario, entrar con esa cuenta y quedarse con todos los
    permisos: una toma de cuenta.

    A los demás usuarios los edita cualquiera con usuarios.editar, aunque
    tengan permisos que él no tiene: el sistema es para un equipo reducido,
    quien gestiona usuarios es de confianza y cada cambio queda en la
    auditoría. Asignar o quitar perfiles sigue teniendo su propia regla (ver
    delegacion.ts).
*/
export const exigirAdministradorParaEditar = async (db: Db, idUsuarioActual: number, idUsuario: number) => {
    if ((await tienePerfilAdministrador(db, idUsuario)) && !(await tienePerfilAdministrador(db, idUsuarioActual))) {
        throw new ForbiddenException('Solo otro administrador puede editar a un administrador');
    }
};

/*
    A un administrador solo lo borra otro administrador. Quien tiene
    usuarios.eliminar sin ser administrador puede borrar a cualquier otro
    usuario, pero no a un administrador: si no, podría ir sacándolos de a uno
    (hasta el último, que igual está protegido).
*/
export const exigirAdministradorParaBorrar = async (db: Db, idUsuarioActual: number, idUsuario: number) => {
    if ((await tienePerfilAdministrador(db, idUsuario)) && !(await tienePerfilAdministrador(db, idUsuarioActual))) {
        throw new ForbiddenException('Solo otro administrador puede eliminar a un administrador');
    }
};

/*
    Antes de un cambio que le saca a un usuario su condición de administrador
    activo (borrarlo, bloquearlo, desactivarlo o quitarle el perfil): tiene que
    quedar otro.
*/
export const exigirOtroAdministrador = async (db: Db, idUsuario: number) => {
    const otros = await db.usuario.count({ where: administradorActivo(idUsuario) });
    if (otros === 0) {
        throw new ConflictException(
            'Es el único administrador activo del sistema: asigná el perfil Administrador a otro usuario antes de hacer este cambio',
        );
    }
};
