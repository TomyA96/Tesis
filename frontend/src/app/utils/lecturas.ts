/*
    Cada acción incluye la lectura de lo que necesita para completarse (ver
    backend/src/auth/decorators/lecturas.ts, que es el que manda: si cambia una
    tabla, cambia la otra). Sirve para saber si se pide una lista que usa un
    formulario. Las pantallas y el menú siguen pidiendo su permiso ".ver".
*/
type Dato = "eventos" | "rubros" | "proveedores" | "fuentes" | "puntosVenta";

const NECESITA: Record<string, Dato[]> = {
    "gastos.ver": ["eventos"],
    "gastos.crear": ["eventos", "rubros", "proveedores"],
    "gastos.editar": ["eventos", "rubros", "proveedores"],
    "ingresos.ver": ["eventos"],
    "ingresos.crear": ["eventos", "rubros", "fuentes"],
    "ingresos.editar": ["eventos", "rubros", "fuentes"],
    "productos.ver": ["eventos"],
    "proveedores.crear": ["rubros"],
    "proveedores.editar": ["rubros"],
    "fuentes.crear": ["rubros"],
    "fuentes.editar": ["rubros"],
    "tickets.asignar": ["puntosVenta"],
};

export const puedeLeer = (puede: (permiso: string) => boolean, dato: Dato) =>
    puede(`${dato}.ver`) || Object.keys(NECESITA).some((permiso) => NECESITA[permiso].includes(dato) && puede(permiso));
