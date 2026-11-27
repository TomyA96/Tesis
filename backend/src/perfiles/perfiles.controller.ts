import { Controller, UseGuards, NotFoundException } from '@nestjs/common';
import { Get, Post, Put, Delete, Param, Body } from '@nestjs/common';
import { PerfilesService } from './perfiles.service';
import { CreatePerfilDto } from './dtos/create.perfil.dto';
import { UpdatePerfilDto } from './dtos/update.perfil.dto';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permisos } from '../auth/decorators/permisos.decorator';
import { ParseIdPipe } from '../utils/parse-id.pipe';

@UseGuards(AuthGuard, PermissionsGuard)
@Controller('perfiles')
export class PerfilesController {
    constructor(private perfilesService: PerfilesService) {}

    @Permisos('perfiles.ver')
    @Get()
    findAll() {
        return this.perfilesService.findAll()
    }

    @Permisos('perfiles.ver')
    @Get(':id')
    async findOne(@Param('id', ParseIdPipe) id: number) {
        const perfil = await this.perfilesService.findOne(id);
        if (!perfil) throw new NotFoundException('No existe el perfil');
        return perfil;
    }

    @Permisos('perfiles.crear')
    @Post()
    createPerfil(@Body() data: CreatePerfilDto) {
        return this.perfilesService.createPerfil(data)
    }

    @Permisos('perfiles.editar')
    @Put(':id')
    updatePerfil(@Param('id', ParseIdPipe) id: number, @Body() data: UpdatePerfilDto) {
        return this.perfilesService.updatePerfil(id, data)
    }

    @Permisos('perfiles.eliminar')
    @Delete(':id')
    removePerfil(@Param('id', ParseIdPipe) id: number) {
        return this.perfilesService.removePerfil(id)
    }
}
