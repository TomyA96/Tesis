import { Body, Controller, Delete, Get, Param, Post, Query, UploadedFile, UseGuards, UseInterceptors, NotFoundException, Request } from '@nestjs/common';
import { ImagenEventoService } from './imagen-evento.service';
import { memoryStorage } from 'multer';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { AlgunPermiso, Permisos } from '../auth/decorators/permisos.decorator';
import { ParseIdPipe } from '../utils/parse-id.pipe';

const limitImages = {
    fileSize: 5 * 1024 * 1024
}

/*
    Las imágenes de los eventos desde el panel. Verlas solo pide estar
    logueado (las usan también las pantallas de Operaciones; el sitio
    público las recibe por /eventos-publicos). Subirlas o borrarlas es
    editar el evento; quien solo crea eventos puede ponerle la imagen al que
    está armando (ver el servicio). Los guards corren ANTES que el FileInterceptor: un
    pedido sin permiso se rechaza sin llegar a guardar el archivo.
*/
@UseGuards(AuthGuard, PermissionsGuard)
@Controller('imagen-evento')
export class ImagenEventoController {
    constructor(private imagenEventoService: ImagenEventoService) {}

    @Get()
    findAllByEvento(@Query('idEvento', ParseIdPipe) idEvento: number) {
        return this.imagenEventoService.findAllByEvento(idEvento)
    }

    @Get(':id')
    async findOne(@Param('id', ParseIdPipe) id: number) {
        const imagen = await this.imagenEventoService.findOne(id);
        if (!imagen) throw new NotFoundException('No existe la imagen');
        return imagen;
    }

    @AlgunPermiso('eventos.editar', 'eventos.crear')
    @UseInterceptors(FileInterceptor('imagen', {
        // Se recibe en memoria: no se escribe nada en el disco hasta revisar qué es (ver el servicio)
        storage: memoryStorage(),
        limits: limitImages,
    }))
    @Post()
    subirImagen(@Body('idEvento', ParseIdPipe) idEvento: number, @UploadedFile() file: Express.Multer.File | undefined, @Request() request: any) {
        return this.imagenEventoService.subirImagen(idEvento, file?.buffer, request.user.sub)
    }

  

    @Permisos('eventos.editar')
    @Delete(':id')
    remove(@Param('id', ParseIdPipe) id: number) {
        return this.imagenEventoService.remove(id)
    }
}
