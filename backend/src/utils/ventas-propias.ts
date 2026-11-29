import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { tienePerfilAdministrador } from '../usuarios/utils/administradores';

/*
    La caja es de cada vendedor (boletería y buffet): ve, anula y reemite solo
    sus ventas, así sus totales son lo que tiene que haber en su caja y nadie
    toca la de otro. El administrador ve y corrige las de todos (el cierre, o
    un vendedor que ya no está).
*/

// Con qué vendedor filtrar la lista de ventas: undefined (sin filtro) para el administrador
export const vendedorVisible = async (db: Prisma.TransactionClient, idUsuario: number) =>
    (await tienePerfilAdministrador(db, idUsuario)) ? undefined : idUsuario;

export const exigirVentaPropia = async (db: Prisma.TransactionClient, venta: { idUsuario: number }, idUsuario: number) => {
    if (venta.idUsuario !== idUsuario && !(await tienePerfilAdministrador(db, idUsuario))) {
        throw new ForbiddenException('Solo podés modificar tus propias ventas');
    }
};
