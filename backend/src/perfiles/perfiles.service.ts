import { Injectable, ConflictException, BadRequestException, NotFoundException } from '@nestjs/common';

// El perfil Administrador es del sistema: siempre tiene todos los permisos
const PERFIL_DEL_SISTEMA = 'El perfil Administrador es del sistema: no se puede modificar ni eliminar';
const PERFIL_EN_USO = 'No se puede eliminar: el perfil tiene usuarios asignados';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePerfilDto } from './dtos/create.perfil.dto';
import { UpdatePerfilDto } from './dtos/update.perfil.dto';
import {  Prisma } from '@prisma/client';
import { mismoNombre } from '../utils/texto';
import { bloquearPermisos, sonTodosLosPermisos, validarQueNadieJunteTodosLosPermisos } from '../usuarios/utils/delegacion';
import { bloquear } from '../utils/bloqueo';
import { cambioDeLista, describirCambios, detalleEdicion, registrarAuditoria } from '../auditorias/registrar';

// Los códigos de unos permisos, para el detalle de la auditoría ("usuarios.ver, eventos.crear")
const codigosDePermisos = async (db: Prisma.TransactionClient, ids: number[]) =>
    (await db.permiso.findMany({ where: { id: { in: ids } }, select: { codigo: true }, orderBy: { codigo: 'asc' } })).map((p) => p.codigo);


@Injectable()
export class PerfilesService {
    constructor(private prisma: PrismaService) {}

    // Con los permisos de cada perfil: la pantalla los usa para filtrar por nombre de permiso o por módulo
    findAll() {
    return this.prisma.perfil.findMany({
      include: { permisos: { select: { permiso: { select: { codigo: true, descripcion: true } } } } },
    });
  }

    findOne(id: number) {
    return this.prisma.perfil.findUnique({ where: { id } });
  }

    /*
        El nombre del perfil es único sin distinguir mayúsculas ni tildes: "Cajero" y
        "cajero" serían el mismo perfil para quien los ve en la lista. La base
        solo controla el nombre exacto (@unique), así que se revisa acá.
    */
    private async validarNombreDisponible(nombre: string, idIgnorado?: number, db: Prisma.TransactionClient = this.prisma) {
        const otros = await db.perfil.findMany({
            where: { id: idIgnorado ? { not: idIgnorado } : undefined },
            select: { nombre: true },
        });
        if (otros.some((otro) => mismoNombre(otro.nombre, nombre))) {
            throw new ConflictException('Ya existe un perfil con ese nombre');
        }
    }

    /*
        Un perfil común no puede tener todos los permisos: sería una copia del
        Administrador sin sus protecciones (a ese solo lo asigna un
        administrador y no se puede modificar). Se revisa al crear y al editar,
        para que no se llegue agregando después el que faltaba.
    */
    private async validarNoTieneTodosLosPermisos(db: Prisma.TransactionClient, ids: number[]) {
        if (await sonTodosLosPermisos(db, ids)) {
            throw new ConflictException('Un perfil no puede tener todos los permisos: para eso está el perfil Administrador');
        }
    }

    async createPerfil(data: CreatePerfilDto)  {
        //separo los datos
        const {idsPermisos, ...datosPerfil} = data
        //armo una transaccion conjunta de 2 querys
        try{
            return await this.prisma.$transaction(async (tx) => {
            // El nombre se revisa adentro, con candado: dos altas al mismo tiempo no crean "Cajero" y "cajero" (ver utils/bloqueo.ts)
            await bloquear(tx, 'perfiles');
            await this.validarNombreDisponible(data.nombre, undefined, tx);
            await this.validarNoTieneTodosLosPermisos(tx, idsPermisos);
            //creo el perfil
            const perfil = await tx.perfil.create({data: datosPerfil})
            //creo la convinacion con los permisos para el perfil
            
            await tx.permisoPerfil.createMany({
                data: idsPermisos.map(idPermiso => ({
                    idPerfil: perfil.id , idPermiso: idPermiso
                }))
            })
            await registrarAuditoria(tx, {
                codigo: 'perfiles.crear',
                descripcion: `Creó el perfil "${perfil.nombre}" con los permisos ${(await codigosDePermisos(tx, idsPermisos)).join(', ')}`,
                tabla: 'Perfiles',
                idRegistro: perfil.id,
            });
            return perfil
        })}
        catch(err){
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
                throw new ConflictException('Ya existe un perfil con ese nombre');
            }
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
                throw new BadRequestException('Uno de los permisos indicados no existe');
            }
            throw err
        }}
        
        
        
  
    // El perfil tiene que existir, y no puede ser el Administrador del sistema (ese no se modifica)
    private async validarNoEsAdministrador(id: number) {
        const perfil = await this.prisma.perfil.findUnique({ where: { id }, select: { esAdministrador: true } });
        if (!perfil) {
            throw new NotFoundException('No existe el perfil');
        }
        if (perfil.esAdministrador) {
            throw new ConflictException(PERFIL_DEL_SISTEMA);
        }
    }

    async updatePerfil(id: number, data: UpdatePerfilDto) {
        await this.validarNoEsAdministrador(id);
        const {idsPermisos, ...datosPerfil} = data;
        try{
            return await this.prisma.$transaction(async (tx) => {
                if (data.nombre) {
                    await bloquear(tx, 'perfiles');
                    await this.validarNombreDisponible(data.nombre, id, tx);
                }
                /*
                    Si cambian los permisos, nadie puede estar asignando este perfil
                    mientras se revisa y se guarda (ver delegacion.ts). Se pide antes de
                    escribir nada: con la fila del perfil ya tomada, se trabarían entre sí.
                */
                if (idsPermisos) {
                    await bloquearPermisos(tx);
                }
                const anterior = await tx.perfil.findUniqueOrThrow({
                    where: { id },
                    include: { permisos: { select: { permiso: { select: { codigo: true } } } } },
                });
                const perfil = await tx.perfil.update({where: {id}, data: datosPerfil})
                if (idsPermisos){
                    await this.validarNoTieneTodosLosPermisos(tx, idsPermisos);
                    await validarQueNadieJunteTodosLosPermisos(tx, id, idsPermisos);
                    await tx.permisoPerfil.deleteMany({where: {idPerfil: id}})
                    await tx.permisoPerfil.createMany({
                        data: idsPermisos.map(idPermiso => ({
                            idPerfil: id , idPermiso: idPermiso
                        }))
                    })
                }
                // Qué cambió, incluidos los permisos que se agregaron y quitaron
                const cambios = describirCambios(anterior, datosPerfil, { nombre: 'Nombre', descripcion: 'Descripción' });
                if (idsPermisos) {
                    const cambio = cambioDeLista('Permisos', anterior.permisos.map((p) => p.permiso.codigo), await codigosDePermisos(tx, idsPermisos));
                    if (cambio) cambios.push(cambio);
                }
                await registrarAuditoria(tx, {
                    codigo: 'perfiles.editar',
                    descripcion: detalleEdicion(`el perfil "${anterior.nombre}"`, cambios),
                    tabla: 'Perfiles',
                    idRegistro: id,
                });
                return perfil
            })
        }catch(err){
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
                throw new ConflictException('Ya existe un perfil con ese nombre');
            }
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
                throw new BadRequestException('Uno de los permisos indicados no existe');
            }
            throw err
        }}
        
       
    
    async removePerfil(id: number) {
        await this.validarNoEsAdministrador(id);

        const getUsuarioPerfil = await this.prisma.usuarioPerfil.count({where: {idPerfil: id}})
        if (getUsuarioPerfil !== 0) {
            throw new ConflictException(PERFIL_EN_USO);
        }
        try{
            return await this.prisma.$transaction(async (tx) => {
                await tx.permisoPerfil.deleteMany({where: {idPerfil: id}});
                const perfil = await tx.perfil.delete({where: { id }})
                await registrarAuditoria(tx, {
                    codigo: 'perfiles.eliminar',
                    descripcion: `Eliminó el perfil "${perfil.nombre}"`,
                    tabla: 'Perfiles',
                    idRegistro: id,
                });
                return perfil
            }) 
            
        }
        catch (err) {
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
                throw new NotFoundException('No existe el perfil');
            }
            // Alguien se lo asignó a un usuario justo después del control de arriba: la base no deja
            // borrarlo (y como es una transacción, tampoco se borran sus permisos)
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
                throw new ConflictException(PERFIL_EN_USO);
            }
            throw err;
        }}
        

        
  
}
