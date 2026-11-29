import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
})

const prisma = new PrismaClient({ adapter })

// prisma/seed.ts
const permisos = [
    // Usuarios
    { codigo: 'usuarios.ver', descripcion: 'Ver usuarios' },
    { codigo: 'usuarios.crear', descripcion: 'Crear usuarios' },
    { codigo: 'usuarios.editar', descripcion: 'Editar usuarios' },
    { codigo: 'usuarios.eliminar', descripcion: 'Eliminar usuarios' },

    // Perfiles
    { codigo: 'perfiles.ver', descripcion: 'Ver perfiles' },
    { codigo: 'perfiles.crear', descripcion: 'Crear perfiles' },
    { codigo: 'perfiles.editar', descripcion: 'Editar perfiles' },
    { codigo: 'perfiles.eliminar', descripcion: 'Eliminar perfiles' },

    // Eventos
    { codigo: 'eventos.ver', descripcion: 'Ver eventos' },
    { codigo: 'eventos.crear', descripcion: 'Crear eventos' },
    { codigo: 'eventos.editar', descripcion: 'Editar eventos' },
    { codigo: 'eventos.eliminar', descripcion: 'Eliminar eventos' },
    { codigo: 'eventos.publicar', descripcion: 'Publicar eventos' },
    { codigo: 'eventos.concluir', descripcion: 'Finalizar, suspender o cancelar eventos' },

    // Entradas
    { codigo: 'entradas.ver', descripcion: 'Ver entradas' },
    { codigo: 'entradas.crear', descripcion: 'Crear entradas' },
    { codigo: 'entradas.editar', descripcion: 'Editar entradas' },
    { codigo: 'entradas.eliminar', descripcion: 'Eliminar entradas' },
    { codigo: 'entradas.publicar', descripcion: 'Publicar entradas' },
    { codigo: 'entradas.imprimir', descripcion: 'Generar tickets físicos' },
    { codigo: 'entradas.vender', descripcion: 'Vender entradas en puerta o boletería' },

    // Tickets (los de cada lote, ya creados)
    { codigo: 'tickets.ver', descripcion: 'Ver los tickets de una jornada' },
    { codigo: 'tickets.asignar', descripcion: 'Asignar tickets físicos a puntos de venta' },
    { codigo: 'tickets.anular', descripcion: 'Anular tickets que no se vendieron' },

    // Rendiciones (lo que vendieron los puntos de venta)
    { codigo: 'rendiciones.ver', descripcion: 'Ver lo pendiente y el historial de rendiciones' },
    { codigo: 'rendiciones.registrar', descripcion: 'Registrar la rendición de un punto de venta' },

    // Ventas
    { codigo: 'ventas.ver', descripcion: 'Ver las ventas y la recaudación de un evento' },
    { codigo: 'compras.reenviar', descripcion: 'Reenviar por mail las entradas de una compra online (y corregir el email del cliente)' },

    // Reembolsos (el schema modela un paso de aprobación: Pendiente → Procesado / Rechazado)
    // Las devoluciones las pide el comprador (o se generan al cancelar): en el sistema solo se gestionan
    { codigo: 'reembolsos.aprobar', descripcion: 'Gestionar devoluciones de entradas: cargar, aprobar o rechazar' },

    // Rubros
    { codigo: 'rubros.ver', descripcion: 'Ver rubros' },
    { codigo: 'rubros.crear', descripcion: 'Crear rubros' },
    { codigo: 'rubros.editar', descripcion: 'Editar rubros' },
    { codigo: 'rubros.eliminar', descripcion: 'Eliminar rubros' },

    // Proveedores
    { codigo: 'proveedores.ver', descripcion: 'Ver proveedores' },
    { codigo: 'proveedores.crear', descripcion: 'Crear proveedores' },
    { codigo: 'proveedores.editar', descripcion: 'Editar proveedores' },
    { codigo: 'proveedores.eliminar', descripcion: 'Eliminar proveedores' },

    // Puntos de venta (locales a los que se les reparten tickets físicos)
    { codigo: 'puntosVenta.ver', descripcion: 'Ver puntos de venta' },
    { codigo: 'puntosVenta.crear', descripcion: 'Crear puntos de venta' },
    { codigo: 'puntosVenta.editar', descripcion: 'Editar puntos de venta' },
    { codigo: 'puntosVenta.eliminar', descripcion: 'Eliminar puntos de venta' },

    // Fuentes de ingreso
    { codigo: 'fuentes.ver', descripcion: 'Ver fuentes de ingreso' },
    { codigo: 'fuentes.crear', descripcion: 'Crear fuentes de ingreso' },
    { codigo: 'fuentes.editar', descripcion: 'Editar fuentes de ingreso' },
    { codigo: 'fuentes.eliminar', descripcion: 'Eliminar fuentes de ingreso' },

    // Productos
    { codigo: 'productos.ver', descripcion: 'Ver productos' },
    { codigo: 'productos.crear', descripcion: 'Crear productos' },
    { codigo: 'productos.editar', descripcion: 'Editar productos' },
    { codigo: 'productos.eliminar', descripcion: 'Eliminar productos' },
    { codigo: 'productos.asignar', descripcion: 'Armar la lista de productos' },

    // Ingresos
    { codigo: 'ingresos.ver', descripcion: 'Ver ingresos de un evento' },
    { codigo: 'ingresos.crear', descripcion: 'Registrar ingresos' },
    { codigo: 'ingresos.editar', descripcion: 'Editar ingresos' },
    { codigo: 'ingresos.eliminar', descripcion: 'Eliminar ingresos' },

    // Gastos
    { codigo: 'gastos.ver', descripcion: 'Ver gastos de un evento' },
    { codigo: 'gastos.crear', descripcion: 'Registrar gastos' },
    { codigo: 'gastos.editar', descripcion: 'Editar gastos' },
    { codigo: 'gastos.eliminar', descripcion: 'Eliminar gastos' },

    // Informes
    // Exportar informes (informes.exportar) queda para la próxima versión: ver PERMISOS_RETIRADOS
    {codigo: 'informes.ver', descripcion: 'Ver informes'},

    // Buffet
    { codigo: 'buffet.vender', descripcion: 'Registrar ventas en el buffet' },

    // Accesos
    { codigo: 'accesos.registrar', descripcion: 'Escanear QR, registrar el ingreso al evento y ver los ingresos' },

    // Auditoría (solo consulta: los registros los crea el sistema)
    { codigo: 'auditorias.ver', descripcion: 'Consultar el registro de auditoría' },

    
]

async function seedPermisos() {
  for (const permiso of permisos) {
    await prisma.permiso.upsert({
      where: {
        codigo: permiso.codigo,
      },
      update: {
        descripcion: permiso.descripcion,
      },
      create: {
        codigo: permiso.codigo,
        descripcion: permiso.descripcion,
      },
    });
  }
}

/*
    El perfil Administrador del sistema (esAdministrador = true). Si no existe
    se crea; si existe, se le cargan los permisos que le falten. El sistema ya
    le da todos los permisos aunque no tenga las filas (ver
    UsuariosService.getPermissionsUser), pero así la pantalla de perfiles los
    muestra marcados.
*/
async function seedAdministrador() {
  let perfil = await prisma.perfil.findFirst({ where: { esAdministrador: true } });
  if (!perfil) {
    perfil = await prisma.perfil.upsert({
      where: { nombre: 'Administrador' },
      update: { esAdministrador: true },
      create: { nombre: 'Administrador', descripcion: 'Acceso total al sistema', esAdministrador: true },
    });
  }
  const todos = await prisma.permiso.findMany({ select: { id: true } });
  await prisma.permisoPerfil.createMany({
    data: todos.map((permiso) => ({ idPerfil: perfil.id, idPermiso: permiso.id })),
    skipDuplicates: true,
  });
}

/*
    Permisos que existieron y se sacaron porque ninguna función los usa.
    Sacarlos de la lista de arriba no alcanza (el upsert no borra), así que
    se borran acá, junto con sus asignaciones a perfiles. Así tampoco
    aparecen como casillas al armar un perfil.
*/
const PERMISOS_RETIRADOS = [
    'informes.exportar', // exportar informes: próxima versión
    'reembolsos.solicitar', // la devolución la pide el comprador, no un usuario del sistema
    'administracion.ver', // ninguna pantalla lo pedía: a Administración se entra con los permisos de lo que hay adentro
    'accesos.ver', // quedó dentro de accesos.registrar: solo no habilitaba ninguna pantalla
];

async function quitarPermisosRetirados() {
    const retirados = await prisma.permiso.findMany({ where: { codigo: { in: PERMISOS_RETIRADOS } }, select: { id: true, codigo: true } });
    if (retirados.length === 0) return;
    const ids = retirados.map((p) => p.id);
    await prisma.$transaction([
        prisma.permisoPerfil.deleteMany({ where: { idPermiso: { in: ids } } }),
        prisma.permiso.deleteMany({ where: { id: { in: ids } } }),
    ]);
    console.log(`Permisos retirados: ${retirados.map((p) => p.codigo).join(', ')}`);
}

async function main() {
    await quitarPermisosRetirados()
    await seedPermisos()
    await seedAdministrador()
    console.log('Carga de permisos completada.')
}

main()
    .catch((error) => {
        console.error(error);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });