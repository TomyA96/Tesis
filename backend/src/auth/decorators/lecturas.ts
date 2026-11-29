/*
    Cada acción incluye la lectura de lo que necesita para completarse: quien
    puede registrar un gasto puede consultar los rubros y proveedores que va a
    elegir, sin tener "rubros.ver" ni "proveedores.ver". No se le entrega el
    permiso: las pantallas de Rubros o Proveedores le siguen cerradas.

    Es la única tabla que lo define en el servidor. La pantalla tiene una copia
    (frontend/src/app/utils/lecturas.ts): si cambia una, cambia la otra.
*/
export type Dato = 'eventos' | 'rubros' | 'proveedores' | 'fuentes' | 'puntosVenta';

const NECESITA: Record<string, Dato[]> = {
    'gastos.ver': ['eventos'],
    'gastos.crear': ['eventos', 'rubros', 'proveedores'],
    'gastos.editar': ['eventos', 'rubros', 'proveedores'],
    'ingresos.ver': ['eventos'],
    'ingresos.crear': ['eventos', 'rubros', 'fuentes'],
    'ingresos.editar': ['eventos', 'rubros', 'fuentes'],
    'productos.ver': ['eventos'],
    'proveedores.crear': ['rubros'],
    'proveedores.editar': ['rubros'],
    'fuentes.crear': ['rubros'],
    'fuentes.editar': ['rubros'],
    'tickets.asignar': ['puntosVenta'],
};

// Quién puede pedir esa lista: quien la puede ver y quien tiene una acción que la usa
export const quienPuedeLeer = (dato: Dato): string[] => [
    `${dato}.ver`,
    ...Object.keys(NECESITA).filter((permiso) => NECESITA[permiso].includes(dato)),
];
