import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { permisosDelUsuario } from '../usuarios/utils/delegacion';
import { PrismaService } from '../prisma/prisma.service';
import { join } from 'path';
import { mkdir, unlink, writeFile } from 'fs/promises';
import { randomUUID } from 'crypto';
import { extensionDeImagen } from './utils/tipo-imagen';
import { bloquearEvento } from '../utils/bloqueo';

const CARPETA = '/uploads/eventos';

@Injectable()
export class ImagenEventoService {
    constructor(private prisma: PrismaService) {}

    findAllByEvento(idEvento: number) {
        return this.prisma.imagenEvento.findMany({where: {idEvento}});
    }

    findOne(id: number) {
        return this.prisma.imagenEvento.findUnique({ where: { id } });
    }

    /*
        Guarda la imagen del evento (tiene una sola: reemplaza la que hubiera).
        Primero se revisa todo y recién entonces se escribe el archivo, así un
        pedido rechazado no deja nada en el disco ni toca la imagen anterior.
        El nombre y la extensión los pone el sistema: del archivo recibido no
        se usa más que el contenido.
    */
    async subirImagen(idEvento: number, contenido: Buffer | undefined, idUsuario: number) {
        if (!contenido) {
            throw new BadRequestException('Elegí una imagen para subir');
        }
        const extension = extensionDeImagen(contenido);
        if (!extension) {
            throw new BadRequestException('La imagen tiene que ser JPG, PNG o WEBP');
        }
        const evento = await this.prisma.evento.findUnique({ where: { id: idEvento } })
        if (!evento){
            throw new NotFoundException('No existe el evento')
        }
        if (evento.estado === 'Finalizado'){
            throw new ConflictException('No se puede asociar una imagen a un evento que ya concluyo')
        }
        await this.validarQuienSube(this.prisma, evento, idUsuario);

        const url = `${CARPETA}/${randomUUID()}.${extension}`;
        await mkdir(join(process.cwd(), CARPETA), { recursive: true });
        await writeFile(join(process.cwd(), url), contenido);

        let resultado;
        try {
            // Con el candado: dos subidas a la vez se hacen una después de la otra y queda una sola
            resultado = await this.prisma.$transaction(async (tx) => {
                await bloquearEvento(tx, idEvento);
                const actual = await tx.evento.findUnique({ where: { id: idEvento } });
                if (!actual) {
                    throw new NotFoundException('No existe el evento')
                }
                if (actual.estado === 'Finalizado') {
                    throw new ConflictException('No se puede asociar una imagen a un evento que ya concluyo')
                }
                await this.validarQuienSube(tx, actual, idUsuario);
                const anteriores = await tx.imagenEvento.findMany({ where: { idEvento } });
                const nueva = await tx.imagenEvento.create({ data: { idEvento, url } });
                await tx.imagenEvento.deleteMany({ where: { id: { in: anteriores.map((a) => a.id) } } });
                return { nueva, anteriores };
            }, { timeout: 20000 });
        } catch (err) {
            // Si no se pudo registrar, el archivo no queda suelto
            await this.borrarArchivo(url);
            throw err;
        }
        // Los archivos anteriores se borran al final, con el cambio ya guardado
        for (const anterior of resultado.anteriores) {
            await this.borrarArchivo(anterior.url);
        }
        return resultado.nueva;
    }

    /*
        Cambiar imágenes es editar el evento. Quien solo tiene "eventos.crear"
        puede ponerle la primera a un evento en borrador (el que acaba de
        armar), pero no reemplazar la de otro ni tocar uno publicado.
    */
    private async validarQuienSube(db: Prisma.TransactionClient, evento: { id: number; estado: string }, idUsuario: number) {
        if ((await permisosDelUsuario(db, idUsuario)).has('eventos.editar')) return;
        if (evento.estado !== 'Borrador' || (await db.imagenEvento.count({ where: { idEvento: evento.id } })) > 0) {
            throw new ForbiddenException('Para cambiar la imagen de este evento hace falta el permiso para editar eventos');
        }
    }

    /*
        Quitar la imagen sin poner otra: solo con el evento en Borrador, porque
        un evento publicado la necesita. Reemplazarla es subir una nueva.
    */
    async remove(id: number) {
        const previa = await this.prisma.imagenEvento.findUnique({ where: { id } });
        if (!previa) return;

        const quitada = await this.prisma.$transaction(async (tx) => {
            // Con el candado: el evento no se publica mientras se le quita la imagen
            await bloquearEvento(tx, previa.idEvento);
            const imagen = await tx.imagenEvento.findUnique({ where: { id }, include: { evento: { select: { estado: true } } } });
            if (!imagen) return;
            if (imagen.evento.estado !== 'Borrador') {
                throw new ConflictException('Solo se puede quitar la imagen de un evento en borrador: subí otra para reemplazarla');
            }
            return tx.imagenEvento.delete({ where: { id } });
        }, { timeout: 20000 });
        if (quitada) {
            await this.borrarArchivo(quitada.url);
        }
        return quitada;
    }

    // Solo el archivo del disco: el registro lo borra quien llama
    async borrarArchivo(url: string) {
        try {
            await unlink(join(process.cwd(), url));
        } catch {
            // el archivo ya no estaba en disco — no importa
        }
    }
}
