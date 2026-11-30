import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { VentasService } from './ventas.service';
import { FiltrosOrdenesDto, FiltrosTicketsVendidosDto } from './dtos/filtros-ventas.dto';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permisos } from '../auth/decorators/permisos.decorator';
import { ParseIdOpcionalPipe, ParseIdPipe } from '../utils/parse-id.pipe';

/*
    Consulta de las ventas de un evento: solo lectura, con ventas.ver.
    (Reenviar las entradas de una orden es una acción aparte, con su propio
    permiso: POST /compras/:id/reenviar-entradas.)
*/
@UseGuards(AuthGuard, PermissionsGuard)
@Permisos('ventas.ver')
@Controller('ventas')
export class VentasController {
    constructor(private ventasService: VentasService) {}

    // GET /ventas/opciones?idEvento=5 → el evento, sus jornadas y sus lotes (para los filtros)
    @Get('opciones')
    opciones(@Query('idEvento', ParseIdPipe) idEvento: number) {
        return this.ventasService.opcionesDeFiltro(idEvento);
    }

    // GET /ventas/pagos-a-devolver (todos los eventos) o ?idEvento=5
    @Get('pagos-a-devolver')
    pagosADevolver(@Query('idEvento', ParseIdOpcionalPipe) idEvento?: number) {
        return this.ventasService.pagosADevolver(idEvento);
    }

    // GET /ventas/tickets?idEvento=5&idJornada=2&estado=Usado&canal=Online&buscar=juan&pagina=1
    @Get('tickets')
    tickets(@Query() filtros: FiltrosTicketsVendidosDto) {
        return this.ventasService.ticketsVendidos(filtros);
    }

    // GET /ventas/ordenes?idEvento=5&estado=Aprobada&mail=no&buscar=12&pagina=1
    @Get('ordenes')
    ordenes(@Query() filtros: FiltrosOrdenesDto) {
        return this.ventasService.ordenesOnline(filtros);
    }
}
