/*
    Catálogo de acciones de la auditoría: cada código que se guarda en
    Auditoria.codigo, con el nombre que ve el usuario y el módulo al que
    pertenece (para filtrar en la pantalla de Auditorías).

    Está en el código y no en una tabla porque cada acción la escribe el
    propio backend: agregar una acción nueva es agregar una línea acá y
    registrarla en el servicio que la hace. El tipo CodigoAccion hace que
    TypeScript rechace un código que no esté en esta lista.

    Los códigos son más finos que los permisos: con eventos.concluir se
    finaliza, suspende o cancela, pero en la auditoría cada una tiene su
    código para poder filtrar, por ejemplo, todas las cancelaciones.
*/

export const MODULOS = ['Seguridad', 'Eventos', 'Entradas', 'Finanzas', 'Catálogos'] as const;
export type Modulo = (typeof MODULOS)[number];

const accion = (nombre: string, modulo: Modulo) => ({ nombre, modulo });

export const ACCIONES = {
    // Seguridad
    'sesion.ingreso': accion('Inicio de sesión', 'Seguridad'),
    'sesion.cierre': accion('Cierre de sesión', 'Seguridad'),
    'sesion.ingresoFallido': accion('Inicio de sesión fallido', 'Seguridad'),
    'acceso.denegado': accion('Acceso denegado', 'Seguridad'),
    'usuarios.crear': accion('Crear usuario', 'Seguridad'),
    'usuarios.editar': accion('Editar usuario', 'Seguridad'),
    'usuarios.eliminar': accion('Eliminar usuario', 'Seguridad'),
    'usuarios.asignarPerfil': accion('Asignar perfil', 'Seguridad'),
    'usuarios.quitarPerfil': accion('Quitar perfil', 'Seguridad'),
    'perfiles.crear': accion('Crear perfil', 'Seguridad'),
    'perfiles.editar': accion('Editar perfil', 'Seguridad'),
    'perfiles.eliminar': accion('Eliminar perfil', 'Seguridad'),

    // Eventos y jornadas
    'eventos.crear': accion('Crear evento', 'Eventos'),
    'eventos.editar': accion('Editar evento', 'Eventos'),
    'eventos.publicar': accion('Publicar evento', 'Eventos'),
    'eventos.suspender': accion('Suspender evento', 'Eventos'),
    'eventos.finalizar': accion('Finalizar evento', 'Eventos'),
    'eventos.cancelar': accion('Cancelar evento', 'Eventos'),
    'eventos.eliminar': accion('Eliminar evento', 'Eventos'),
    'jornadas.crear': accion('Crear jornada', 'Eventos'),
    'jornadas.editar': accion('Editar jornada', 'Eventos'),
    'jornadas.eliminar': accion('Eliminar jornada', 'Eventos'),
    'jornadas.publicar': accion('Publicar jornada', 'Eventos'),
    'jornadas.suspender': accion('Suspender jornada', 'Eventos'),
    'jornadas.cancelar': accion('Cancelar jornada', 'Eventos'),
    'jornadas.finalizar': accion('Finalizar jornada', 'Eventos'),
    'jornadas.reprogramar': accion('Reprogramar jornada', 'Eventos'),

    // Entradas (lotes) y tickets
    'entradas.crear': accion('Crear lote de entradas', 'Entradas'),
    'entradas.editar': accion('Editar lote de entradas', 'Entradas'),
    'entradas.eliminar': accion('Eliminar lote de entradas', 'Entradas'),
    'entradas.publicar': accion('Publicar lote de entradas', 'Entradas'),
    'entradas.habilitar': accion('Habilitar lote de entradas', 'Entradas'),
    'entradas.deshabilitar': accion('Deshabilitar lote de entradas', 'Entradas'),
    'entradas.anular': accion('Anular lote de entradas', 'Entradas'),
    'entradas.imprimir': accion('Imprimir lote de entradas', 'Entradas'),
    'entradas.configurarBoleteria': accion('Configurar boletería', 'Entradas'),
    'tickets.anular': accion('Anular tickets', 'Entradas'),

    // Finanzas
    'gastos.crear': accion('Registrar gasto', 'Finanzas'),
    'gastos.editar': accion('Editar gasto', 'Finanzas'),
    'gastos.eliminar': accion('Eliminar gasto', 'Finanzas'),
    'ingresos.crear': accion('Registrar ingreso', 'Finanzas'),
    'ingresos.editar': accion('Editar ingreso', 'Finanzas'),
    'ingresos.eliminar': accion('Eliminar ingreso', 'Finanzas'),
    'rendiciones.registrar': accion('Registrar rendición', 'Finanzas'),
    'reembolsos.registrar': accion('Cargar solicitud de reembolso', 'Finanzas'),
    'reembolsos.aprobar': accion('Aprobar reembolso', 'Finanzas'),
    'reembolsos.rechazar': accion('Rechazar reembolso', 'Finanzas'),
    'compras.reenviar': accion('Reenviar entradas por mail', 'Finanzas'),

    // Catálogos
    'productos.crear': accion('Crear producto', 'Catálogos'),
    'productos.editar': accion('Editar producto', 'Catálogos'),
    'productos.eliminar': accion('Eliminar producto', 'Catálogos'),
    'rubros.crear': accion('Crear rubro', 'Catálogos'),
    'rubros.editar': accion('Editar rubro', 'Catálogos'),
    'rubros.eliminar': accion('Eliminar rubro', 'Catálogos'),
    'proveedores.crear': accion('Crear proveedor', 'Catálogos'),
    'proveedores.editar': accion('Editar proveedor', 'Catálogos'),
    'proveedores.eliminar': accion('Eliminar proveedor', 'Catálogos'),
    'fuentes.crear': accion('Crear fuente de ingreso', 'Catálogos'),
    'fuentes.editar': accion('Editar fuente de ingreso', 'Catálogos'),
    'fuentes.eliminar': accion('Eliminar fuente de ingreso', 'Catálogos'),
    'puntosVenta.crear': accion('Crear punto de venta', 'Catálogos'),
    'puntosVenta.editar': accion('Editar punto de venta', 'Catálogos'),
    'puntosVenta.eliminar': accion('Eliminar punto de venta', 'Catálogos'),
} as const;

export type CodigoAccion = keyof typeof ACCIONES;

// Los códigos de un módulo (para el filtro por módulo de la pantalla)
export const codigosDelModulo = (modulo: Modulo) =>
    (Object.keys(ACCIONES) as CodigoAccion[]).filter((codigo) => ACCIONES[codigo].modulo === modulo);

// Nombre legible de un código; si es uno viejo que ya no está en la lista, se muestra el código
export const nombreDeAccion = (codigo: string) => ACCIONES[codigo as CodigoAccion]?.nombre ?? codigo;
export const moduloDeAccion = (codigo: string): Modulo | null => ACCIONES[codigo as CodigoAccion]?.modulo ?? null;
