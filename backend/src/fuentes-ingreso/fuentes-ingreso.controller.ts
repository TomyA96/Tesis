import { Controller, Get, Post, Put, Delete, Param, Body, UseGuards, NotFoundException } from '@nestjs/common';
import { FuentesIngresoService } from './fuentes-ingreso.service';
import { CreateFuenteDto } from './dtos/create.fuente.dto';
import { UpdateFuenteDto } from './dtos/update.fuente.dto';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { AlgunPermiso, Permisos } from '../auth/decorators/permisos.decorator';
import { quienPuedeLeer } from '../auth/decorators/lecturas';
import { ParseIdPipe } from '../utils/parse-id.pipe';

@UseGuards(AuthGuard, PermissionsGuard)
@Controller('fuentes-ingreso')
export class FuentesIngresoController {
    constructor(private fuentesIngresoService: FuentesIngresoService) {}

    // También la piden los formularios que la usan (ver lecturas.ts)
    @AlgunPermiso(...quienPuedeLeer('fuentes'))
    @Get()
    findAll() {
        return this.fuentesIngresoService.findAll()
    }

    @Permisos('fuentes.ver')
    @Get(':id')
    async findOne(@Param('id', ParseIdPipe) id: number) {
        const fuente = await this.fuentesIngresoService.findOne(id);
        if (!fuente) throw new NotFoundException('No existe la fuente de ingreso');
        return fuente;
    }

    @Permisos('fuentes.crear')
    @Post()
    create(@Body() data: CreateFuenteDto) {
        return this.fuentesIngresoService.create(data)
    }

    @Permisos('fuentes.editar')
    @Put(':id')
    update(@Param('id', ParseIdPipe) id: number, @Body() data: UpdateFuenteDto) {
        return this.fuentesIngresoService.update(id, data)
    }

    @Permisos('fuentes.eliminar')
    @Delete(':id')
    remove(@Param('id', ParseIdPipe) id: number) {
        return this.fuentesIngresoService.remove(id)
    }
}
