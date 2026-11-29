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

/*
    El mismo candado en forma compartida: lo pueden tener varios a la vez (no
    se esperan entre ellos) y solo se cruza con quien lo pide con bloquear:
    ese espera a que terminen, y los que llegan después esperan a que él
    termine. Para quien solo necesita que algo no cambie mientras lo usa, como
    las ventas del buffet con los productos.
*/
export const bloquearCompartido = async (tx: Prisma.TransactionClient, nombre: string) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock_shared(hashtext(${nombre}))`;
};

/*
    Rubros, proveedores, fuentes y movimientos se revisan unos contra otros
    (un gasto necesita que el proveedor siga en ese rubro; un rubro no cambia
    de tipo si tiene gastos). Por eso los cuatro comparten un candado: se pide
    antes de revisar, en la misma transacción que guarda. Si además se pide el
    de un nombre ("rubros", "proveedores"...), este va primero, siempre en ese
    orden: así dos pedidos no quedan esperándose uno al otro.
*/
export const bloquearFinanzas = (tx: Prisma.TransactionClient) => bloquear(tx, 'finanzas');

/*
    Lotes, boleterías y jornadas de un mismo evento se revisan unos contra
    otros (capacidad, nombre repetido, horarios que se pisan, que quede al
    menos una jornada): se cargan de a una por vez. Se pide antes de revisar,
    en la misma transacción que guarda; los demás eventos no esperan.
*/
export const bloquearEvento = (tx: Prisma.TransactionClient, idEvento: number) => bloquear(tx, `evento:${idEvento}`);

/*
    El mismo candado para las ventas online (comprar y confirmar un pago): no se
    esperan entre ellas, pero sí a quien esté cerrando o cargando el evento, y
    al revés. Así una compra ve la jornada como quedó, y una cancelación no se
    cruza con un pago que se está confirmando.
*/
export const bloquearEventoCompartido = (tx: Prisma.TransactionClient, idEvento: number) => bloquearCompartido(tx, `evento:${idEvento}`);
