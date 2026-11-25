import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common'
import { AppController } from './app.controller'
import { AppService } from './app.service'
import { PrismaModule } from './prisma/prisma.module'
import { PuntoVentaModule } from './punto-venta/punto-venta.module'
import { RendicionesModule } from './rendiciones/rendiciones.module';
import { EntregasModule } from './entregas/entregas.module';
import { UsuariosModule } from './usuarios/usuarios.module'
import { PerfilesModule } from './perfiles/perfiles.module'
import { UsuarioPerfilModule } from './usuario-perfil/usuario-perfil.module'
import { PermisoPerfilModule } from './permiso-perfil/permiso-perfil.module';
import { PermisosModule } from './permisos/permisos.module';
import { AuditoriasModule } from './auditorias/auditorias.module';
import { EventosModule } from './eventos/eventos.module';
import { EntradasModule } from './entradas/entradas.module';
import { ClientesModule } from './clientes/clientes.module';
import { OrdenCompraModule } from './orden-compra/orden-compra.module';
import { TicketEventoModule } from './ticket-evento/ticket-evento.module';
import { ReembolsosModule } from './reembolsos/reembolsos.module';
import { AccesosModule } from './accesos/accesos.module';
import { ImagenEventoModule } from './imagen-evento/imagen-evento.module';
import { ProductosModule } from './productos/productos.module';
import { ProductoEventoModule } from './producto-evento/producto-evento.module';
import { VentaBuffetModule } from './venta-buffet/venta-buffet.module';
import { VentaPuertaModule } from './venta-puerta/venta-puerta.module';
import { RubrosModule } from './rubros/rubros.module';
import { ProveedoresModule } from './proveedores/proveedores.module';
import { MovimientoFinancieroModule } from './movimiento-financiero/movimiento-financiero.module';
import { AuthModule } from './auth/auth.module';
import { FuentesIngresoModule } from './fuentes-ingreso/fuentes-ingreso.module';
import { ComprasModule } from './compras/compras.module';
import { MercadoPagoModule } from './mercado-pago/mercado-pago.module';
import { InformesModule } from './informes/informes.module';
import { VentasModule } from './ventas/ventas.module';
import { ContextoSolicitudMiddleware } from './utils/contexto-solicitud';

@Module({
  imports: [PrismaModule, PuntoVentaModule, UsuariosModule, PerfilesModule, UsuarioPerfilModule, PermisoPerfilModule, PermisosModule, AuditoriasModule, EventosModule, EntradasModule, ClientesModule, OrdenCompraModule, TicketEventoModule, ReembolsosModule, AccesosModule, ImagenEventoModule, ProductosModule, ProductoEventoModule, VentaBuffetModule, VentaPuertaModule, RubrosModule, ProveedoresModule, MovimientoFinancieroModule, AuthModule, FuentesIngresoModule, ComprasModule, RendicionesModule, EntregasModule, MercadoPagoModule, InformesModule, VentasModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule {
  // En todas las rutas: guarda quién hace el pedido y desde qué IP, para la auditoría (ver utils/contexto-solicitud.ts)
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(ContextoSolicitudMiddleware).forRoutes('*');
  }
}
