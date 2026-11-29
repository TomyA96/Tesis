import { Controller, Get, Put, Post, Delete, Param, Body, UseGuards, NotFoundException } from '@nestjs/common';
import { EventosService } from './eventos.service';
import { JornadasService } from '../jornadas/jornadas.service';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { CreateEventoDto } from './dtos/create.evento.dto';
import { AlgunPermiso, PERMISOS_PARA_VER_JORNADAS, Permisos } from '../auth/decorators/permisos.decorator';
import { quienPuedeLeer } from '../auth/decorators/lecturas';
import { UpdateEventoDto } from './dtos/update.evento.dto';
import { CreateJornadaDto } from '../jornadas/dtos/create.jornada.dto';
import { CreateJornadasLoteDto } from '../jornadas/dtos/create.jornadas-lote.dto';
import { ConcluirEventoDto } from './dtos/concluir.evento.dto';
import { PublicarEventoDto } from './dtos/publicar.evento.dto';
import { ParseIdPipe } from '../utils/parse-id.pipe';

@UseGuards(AuthGuard, PermissionsGuard)
@Controller('eventos')
export class EventosController {
    constructor(private eventosService: EventosService, private jornadasService: JornadasService) {}

    @Permisos('eventos.ver')
    @Get()
    findAll() {
        return this.eventosService.findAll();
    }

    // La piden también Operaciones (ver PERMISOS_PARA_VER_JORNADAS) y Administración (ver lecturas.ts)
    @AlgunPermiso(...PERMISOS_PARA_VER_JORNADAS, ...quienPuedeLeer('eventos'))
    @Get('publicados')
    findAllPublicados() {
        return this.eventosService.findAllPublicados();
    }

    // Va antes de ':id' para que "pendientes-de-cierre" no se tome como un id
    @Permisos('eventos.ver')
    @Get('pendientes-de-cierre')
    pendientesDeCierre() {
        return this.eventosService.pendientesDeCierre();
    }

    // También "Administrar Evento" (ver lecturas.ts)
    @AlgunPermiso(...quienPuedeLeer('eventos'))
    @Get(':id')
    async findOne(@Param('id', ParseIdPipe) id: number) {
        const evento = await this.eventosService.findOne(id);
        if (!evento) throw new NotFoundException('No existe el evento');
        return evento;
    }

    // El estado de cada jornada (publicar, cancelar, etc.) se maneja en JornadasController
    @Permisos('eventos.ver')
    @Get(':id/jornadas')
    findJornadas(@Param('id', ParseIdPipe) id: number) {
        return this.jornadasService.findAllByEvento(id);
    }

    @Permisos('eventos.crear')
    @Post()
    create(@Body() data: CreateEventoDto) {
        return this.eventosService.createEvento(data);
    }

    @Permisos('eventos.editar')
    @Post(':id/jornadas')
    addJornada(@Param('id', ParseIdPipe) id: number, @Body() data: CreateJornadaDto) {
        return this.jornadasService.create(id, data);
    }

    // Varias jornadas de una vez (todas o ninguna)
    @Permisos('eventos.editar')
    @Post(':id/jornadas/lote')
    addJornadas(@Param('id', ParseIdPipe) id: number, @Body() data: CreateJornadasLoteDto) {
        return this.jornadasService.createVarias(id, data.jornadas);
    }

    @Permisos('eventos.editar')
    @Put(':id')
    async updateEvento(@Param('id', ParseIdPipe) id: number, @Body() data: UpdateEventoDto) {
        return this.eventosService.updateEvento(id, data);
    }

    // Qué le falta a cada jornada en Borrador para poder publicarse
    @Permisos('eventos.ver')
    @Get(':id/publicacion')
    revisarPublicacion(@Param('id', ParseIdPipe) id: number) {
        return this.eventosService.revisarPublicacion(id);
    }

    // Activa el evento (si está en Borrador) y publica sus jornadas completas
    @Permisos('eventos.publicar')
    @Put(':id/publicar')
    publicar(@Param('id', ParseIdPipe) id: number, @Body() data?: PublicarEventoDto) {
        return this.eventosService.publicar(id, data?.confirmarIncompletas);
    }

    // Suspende todas las jornadas activas del evento; el evento sigue Activo
    @Permisos('eventos.concluir')
    @Put(':id/suspender')
    suspender(@Param('id', ParseIdPipe) id: number) {
        return this.eventosService.suspender(id);
    }

    // Cierre manual del evento: ninguna jornada puede quedar activa o suspendida
    @Permisos('eventos.concluir')
    @Put(':id/finalizar')
    finalizar(@Param('id', ParseIdPipe) id: number, @Body() data?: ConcluirEventoDto) {
        return this.eventosService.finalizar(id, data?.descartarBorradores);
    }

    // Cancela todas las jornadas activas o suspendidas; el evento sigue Activo hasta que se finalice
    @Permisos('eventos.concluir')
    @Put(':id/cancelar')
    cancelar(@Param('id', ParseIdPipe) id: number) {
        return this.eventosService.cancelar(id);
    }

    @Permisos('eventos.eliminar')
    @Delete(':id')
    removeEvento(@Param('id', ParseIdPipe) id: number) {
        return this.eventosService.removeEvento(id);
    }
}
