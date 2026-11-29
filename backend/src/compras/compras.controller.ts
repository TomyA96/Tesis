import { Body, Controller, Get, Headers, HttpCode, Param, Post, Put, Query, Request, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ComprasService } from './compras.service';
import { CreateCompraDto } from './dtos/create.compra.dto';
import { ReenviarEntradasDto } from './dtos/reenviar-entradas.dto';
import { DevolucionPagoDto } from './dtos/devolucion-pago.dto';
import { MercadoPagoService } from '../mercado-pago/mercado-pago.service';
import { claveDeOrden } from './utils/clave-orden';
import { ParseIdPipe } from '../utils/parse-id.pipe';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permisos } from '../auth/decorators/permisos.decorator';

// Rutas públicas: las usa el cliente que compra (sin login) y Mercado Pago.
// Las excepciones son las del panel (reenviar entradas y registrar la devolución de un pago): piden login y permiso.
@Controller('compras')
export class ComprasController {
    constructor(
        private comprasService: ComprasService,
        private mercadoPago: MercadoPagoService,
    ) {}

    // Con la clave, una compra gratuita (que se aprueba en el momento) puede mostrar sus entradas enseguida
    @Post()
    async createCompra(@Body() compraData: CreateCompraDto) {
        const orden = await this.comprasService.createCompra(compraData);
        return { ...orden, clave: claveDeOrden(orden.id) };
    }

    // Lo consulta la pantalla a la que el cliente vuelve después de pagar
    @Get(':id/estado')
    estado(@Param('id', ParseIdPipe) id: number, @Query('clave') clave: string | undefined) {
        return this.comprasService.estadoDeCompra(id, clave ?? '');
    }

    // Las entradas de una compra aprobada, con sus QR. Pide la clave: el número de orden solo no alcanza
    @Get(':id/entradas')
    entradas(@Param('id', ParseIdPipe) id: number, @Query('clave') clave: string | undefined) {
        return this.comprasService.entradasDeCompra(id, clave ?? '');
    }

    /*
        POST /compras/5/reenviar-entradas  { "email": "nuevo@mail.com" } (el email es opcional)
        Desde el panel, cuando el cliente avisa que no le llegó el mail o que
        escribió mal su email. Los guards van en este método solo: el resto del
        controlador sigue siendo público. El usuario sale del token.
    */
    @Post(':id/reenviar-entradas')
    @UseGuards(AuthGuard, PermissionsGuard)
    @Permisos('compras.reenviar')
    reenviarEntradas(
        @Param('id', ParseIdPipe) id: number,
        @Body() data: ReenviarEntradasDto,
        @Request() request: { user: { sub: number } },
    ) {
        return this.comprasService.reenviarEntradas(id, data.email, request.user.sub);
    }

    /*
        PUT /compras/5/devolucion-pago  { "medio": "Transferencia" }
        Un pago que no dio entradas ya se devolvió. Con el mismo permiso que
        las devoluciones de entradas. Los guards van en este método solo.
    */
    @Put(':id/devolucion-pago')
    @UseGuards(AuthGuard, PermissionsGuard)
    @Permisos('reembolsos.aprobar')
    registrarDevolucionDePago(@Param('id', ParseIdPipe) id: number, @Body() data: DevolucionPagoDto) {
        return this.comprasService.registrarDevolucionDePago(id, data.medio);
    }

    /*
        Mercado Pago llama acá cada vez que cambia una de sus orders (por
        ejemplo, cuando se acredita un pago). Siempre hay que contestar 200
        rápido: si no, Mercado Pago reintenta.
        El aviso en sí no se cree: solo dice "mirá esta order", y el backend
        le pregunta a Mercado Pago cómo está.
    */
    @Post('webhook-mercadopago')
    @HttpCode(200)
    async webhookMercadoPago(
        @Body() body: Record<string, any>,
        @Query('data.id') idEnQuery: string | undefined,
        @Headers('x-signature') firma: string | undefined,
        @Headers('x-request-id') idPedido: string | undefined,
    ) {
        const idDato = String(idEnQuery ?? body?.data?.id ?? '');
        if (!idDato) return { recibido: true };

        if (!this.mercadoPago.validarFirma(firma, idPedido, idDato)) {
            throw new UnauthorizedException('Firma inválida');
        }

        await this.comprasService.sincronizarPorIdMercadoPago(idDato);
        return { recibido: true };
    }
}
