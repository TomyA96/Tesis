/*
    Catálogo de acciones de la auditoría: cada código que se guarda en
    Auditoria.codigo, con el nombre que ve el usuario y el módulo al que
    pertenece (el filtro "Área" de la pantalla de Auditorías).

    Está en el código y no en una tabla porque cada acción la escribe el
    propio backend: agregar una acción nueva es agregar una línea acá y
    registrarla en el servicio que la hace. El tipo CodigoAccion hace que
    TypeScript rechace un código que no esté en esta lista.

    Los códigos son más finos que los permisos: con eventos.concluir se
    finaliza, suspende o cancela, pero en la auditoría cada una tiene su
    código para poder filtrar, por ejemplo, todas las cancelaciones.
*/

// Son las secciones del menú donde se hace cada acción (Informes no cambia nada y lo de Operaciones queda en sus propias tablas)
export const MODULOS = ['Seguridad', 'Eventos', 'Administración'] as const;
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
    // Asignar y quitar perfil ya no se registran por separado (los perfiles se cambian al editar el
    // usuario). Los dos códigos quedan para que los registros viejos sigan mostrando nombre y área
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

    // Entradas (lotes), tickets, puntos de venta, rendiciones y devoluciones
    'entradas.crear': accion('Crear lote de entradas', 'Eventos'),
    'entradas.editar': accion('Editar lote de entradas', 'Eventos'),
    'entradas.eliminar': accion('Eliminar lote de entradas', 'Eventos'),
    'entradas.publicar': accion('Publicar lote de entradas', 'Eventos'),
    'entradas.habilitar': accion('Habilitar lote de entradas', 'Eventos'),
    'entradas.deshabilitar': accion('Deshabilitar lote de entradas', 'Eventos'),
    'entradas.anular': accion('Anular lote de entradas', 'Eventos'),
    'entradas.imprimir': accion('Imprimir lote de entradas', 'Eventos'),
    'entradas.configurarBoleteria': accion('Configurar boletería', 'Eventos'),
    'tickets.quitarAsignacion': accion('Quitar asignación de tickets', 'Eventos'),
    'tickets.anular': accion('Anular tickets', 'Eventos'),

    // Gastos e ingresos, rendiciones, devoluciones y reenvío de entradas
    'gastos.crear': accion('Registrar gasto', 'Administración'),
    'gastos.editar': accion('Editar gasto', 'Administración'),
    'gastos.eliminar': accion('Eliminar gasto', 'Administración'),
    'ingresos.crear': accion('Registrar ingreso', 'Administración'),
    'ingresos.editar': accion('Editar ingreso', 'Administración'),
    'ingresos.eliminar': accion('Eliminar ingreso', 'Administración'),
    'rendiciones.registrar': accion('Registrar rendición', 'Eventos'),
    'reembolsos.registrar': accion('Cargar solicitud de reembolso', 'Eventos'),
    'reembolsos.aprobar': accion('Aprobar reembolso', 'Eventos'),
    'reembolsos.rechazar': accion('Rechazar reembolso', 'Eventos'),
    'compras.reenviar': accion('Reenviar entradas por mail', 'Eventos'),
    'compras.devolverPago': accion('Registrar devolución de un pago', 'Eventos'),

    // Catálogos y puntos de venta
    'productos.crear': accion('Crear producto', 'Administración'),
    'productos.editar': accion('Editar producto', 'Administración'),
    'productos.eliminar': accion('Eliminar producto', 'Administración'),
    'productos.armarLista': accion('Armar lista de productos', 'Administración'),
    'rubros.crear': accion('Crear rubro', 'Administración'),
    'rubros.editar': accion('Editar rubro', 'Administración'),
    'rubros.eliminar': accion('Eliminar rubro', 'Administración'),
    'proveedores.crear': accion('Crear proveedor', 'Administración'),
    'proveedores.editar': accion('Editar proveedor', 'Administración'),
    'proveedores.eliminar': accion('Eliminar proveedor', 'Administración'),
    'fuentes.crear': accion('Crear fuente de ingreso', 'Administración'),
    'fuentes.editar': accion('Editar fuente de ingreso', 'Administración'),
    'fuentes.eliminar': accion('Eliminar fuente de ingreso', 'Administración'),
    'puntosVenta.crear': accion('Crear punto de venta', 'Eventos'),
    'puntosVenta.editar': accion('Editar punto de venta', 'Eventos'),
    'puntosVenta.eliminar': accion('Eliminar punto de venta', 'Eventos'),
} as const;

export type CodigoAccion = keyof typeof ACCIONES;

// Los códigos de un módulo (para el filtro por módulo de la pantalla)
export const codigosDelModulo = (modulo: Modulo) =>
    (Object.keys(ACCIONES) as CodigoAccion[]).filter((codigo) => ACCIONES[codigo].modulo === modulo);

// Nombre legible de un código; si es uno viejo que ya no está en la lista, se muestra el código
export const nombreDeAccion = (codigo: string) => ACCIONES[codigo as CodigoAccion]?.nombre ?? codigo;
export const moduloDeAccion = (codigo: string): Modulo | null => ACCIONES[codigo as CodigoAccion]?.modulo ?? null;
