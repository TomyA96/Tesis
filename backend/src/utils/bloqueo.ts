import { Prisma } from '@prisma/client';

/*
    Candado de la base para las operaciones "revisar y después guardar".

    El problema: dos pedidos que llegan al mismo tiempo (un doble clic, dos
    pestañas, dos usuarios) hacen los dos la revisión ANTES de que el otro
    guarde. Los dos ven "no hay otro producto con ese nombre" o "queda otro
    administrador", y los dos guardan.

    La solución: dentro de una transacción, antes de revisar, se pide un
    candado con un nombre ("productos", "administradores"...). PostgreSQL deja
    pasar a uno solo por vez con el mismo nombre: el segundo espera hasta que
    la transacción del primero termine, y recién ahí revisa (y ya ve lo que
    guardó el primero). El candado se suelta solo al terminar la transacción.

    pg_advisory_xact_lock pide un número: hashtext convierte el nombre en uno.
    Solo frena a quien pide el MISMO candado: el resto del sistema sigue normal.
    (Se lee "SELECT 1 FROM ..." porque la función no devuelve nada, y Prisma
    no sabe leer una columna vacía.)
*/
export const bloquear = async (tx: Prisma.TransactionClient, nombre: string) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${nombre}))`;
};
