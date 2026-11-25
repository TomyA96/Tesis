import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuditoriasService } from './auditorias.service';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permisos } from '../auth/decorators/permisos.decorator';
import { FiltrosAuditoriaDto } from './dtos/filtros-auditoria.dto';

/*
    La auditoría solo se consulta. Los registros los crea el propio backend
    (registrarAuditoria) cuando pasa algo que hay que dejar asentado: si se
    pudieran crear, editar o borrar desde afuera, el registro dejaría de
    servir como prueba de lo que pasó. Por eso no hay POST, PUT ni DELETE.
*/
@UseGuards(AuthGuard, PermissionsGuard)
@Permisos('auditorias.ver')
@Controller('auditorias')
export class AuditoriasController {
    constructor(private auditoriasService: AuditoriasService) {}

    // Los registros, filtrados y paginados (lo más nuevo primero)
    @Get()
    buscar(@Query() filtros: FiltrosAuditoriaDto) {
        return this.auditoriasService.buscar(filtros);
    }

    // Opciones de los filtros: usuarios, módulos y acciones
    @Get('opciones')
    opciones() {
        return this.auditoriasService.opciones();
    }

    // Los datos del panel de Seguridad
    @Get('resumen')
    resumen() {
        return this.auditoriasService.resumen();
    }
}
