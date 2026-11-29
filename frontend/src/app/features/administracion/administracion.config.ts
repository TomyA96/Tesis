/*
    Quién entra a las pantallas de gastos, ingresos y productos de un evento.
    Hay dos niveles, y salen de los permisos de siempre (no hay uno aparte):
    - Registrar rápido, desde el inicio de Administración: "crear".
    - "Administrar Evento", para revisar y corregir lo cargado y armar la lista
      de productos: hay que poder VER algo de lo que está adentro.
    Los usan las rutas, el menú y las tarjetas del inicio, para que coincidan.
    Siempre se piden además junto con "eventos.ver".
*/

// Con al menos uno se puede abrir la pantalla de un evento ("Administrar Evento")
export const PERMISOS_ADMINISTRAR_EVENTO = ["gastos.ver", "ingresos.ver", "productos.ver"];

// Los que tienen que ver con la plata del evento
export const PERMISOS_DE_MOVIMIENTOS = ["gastos.ver", "ingresos.ver", "gastos.crear", "ingresos.crear"];

// Con al menos uno se entra al inicio de Administración: a registrar o a administrar
export const PERMISOS_DEL_INICIO = [...PERMISOS_DE_MOVIMIENTOS, "productos.ver"];
