/*
    Los permisos se agrupan en los cinco módulos del sistema (los mismos del menú).
    El código de cada permiso empieza con su área ("eventos.crear" → "eventos"):
    acá se dice a qué módulo pertenece cada área.
*/
export const MODULOS_PERMISOS = ["Seguridad", "Eventos", "Administración", "Operaciones", "Informes"] as const;
export type ModuloPermiso = (typeof MODULOS_PERMISOS)[number];

const MODULO_DE_AREA: Record<string, ModuloPermiso> = {
    usuarios: "Seguridad",
    perfiles: "Seguridad",
    auditorias: "Seguridad",
    eventos: "Eventos",
    entradas: "Eventos",
    tickets: "Eventos",
    rendiciones: "Eventos",
    ventas: "Eventos",
    compras: "Eventos",
    reembolsos: "Eventos",
    puntosVenta: "Eventos",
    rubros: "Administración",
    proveedores: "Administración",
    fuentes: "Administración",
    productos: "Administración",
    administracion: "Administración",
    ingresos: "Administración",
    gastos: "Administración",
    buffet: "Operaciones",
    accesos: "Operaciones",
    informes: "Informes",
};

// Vender entradas en la puerta es una función de Operaciones aunque su permiso empiece con "entradas"
export const moduloDePermiso = (codigo: string): ModuloPermiso | null =>
    codigo === "entradas.vender" ? "Operaciones" : (MODULO_DE_AREA[codigo.split(".")[0]] ?? null);
