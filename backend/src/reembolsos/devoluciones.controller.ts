import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ReembolsosService } from './reembolsos.service';
import { SolicitarDevolucionDto } from './dtos/reembolsos.dto';
import { ParseIdPipe } from '../utils/parse-id.pipe';

/*
    Rutas PÚBLICAS (sin iniciar sesión) para que el comprador online pida la
    devolución de sus entradas desde el link del mail de aviso de suspensión.

    No llevan guards: lo que protege es la clave del link (la misma de "ver
    mi compra", una firma del número de orden que solo puede hacer el
    backend). Sin la clave, el número de orden solo no alcanza.
*/
@Controller('devoluciones')
export class DevolucionesController {
    constructor(private reembolsosService: ReembolsosService) {}

    // GET /devoluciones/5?clave=...  Las entradas de la compra y cuáles se pueden devolver
    @Get(':idOrden')
    deCompra(@Param('idOrden', ParseIdPipe) idOrden: number, @Query('clave') clave: string | undefined) {
        return this.reembolsosService.deCompra(idOrden, clave ?? '');
    }

    // POST /devoluciones/5  { clave, idsTickets, motivo? }  Las deja pendientes para que el encargado las apruebe
    @Post(':idOrden')
    solicitar(@Param('idOrden', ParseIdPipe) idOrden: number, @Body() data: SolicitarDevolucionDto) {
        return this.reembolsosService.solicitarOnline(idOrden, data);
    }
}
