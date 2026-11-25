import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

/*
    Rechaza un body con campos en null.

    El problema: @IsOptional() de class-validator trata null igual que
    "no vino" y saltea todas las validaciones del campo. Los DTOs de edición
    (PartialType) lo ponen en TODOS sus campos, así que {"nombre": null}
    pasaba la validación, llegaba a Prisma y este lo rechazaba porque la
    columna no admite nulos: la respuesta era un 500 en vez de un 400.

    Este pipe corre ANTES del ValidationPipe (ver main.ts) y mira solo los
    campos de primer nivel del body. Si alguno es null responde 400 con un
    mensaje en castellano, salvo los que están en ACEPTAN_NULL: los campos
    opcionales que se guardan como null a propósito para "borrar" el dato
    (el email de un proveedor, el número de factura de un gasto...).

    Para que un campo nuevo acepte null hay que agregarlo en ACEPTAN_NULL,
    con el nombre de la clase del DTO. Las clases de edición se anotan
    aparte porque PartialType no hereda esta lista.
*/
const ACEPTAN_NULL: Record<string, string[]> = {
    CreateGastoDto: ['nroFactura', 'descripcion'],
    UpdateGastoDto: ['nroFactura', 'descripcion'],
    CreateIngresoDto: ['nroFactura', 'descripcion'],
    UpdateIngresoDto: ['nroFactura', 'descripcion'],
    CreateProveedorDto: ['email', 'telefono'],
    UpdateProveedorDto: ['email', 'telefono'],
    CreateFuenteDto: ['email', 'telefono'],
    UpdateFuenteDto: ['email', 'telefono'],
    CreatePuntoVentaDto: ['telefono'],
    UpdatePuntoVentaDto: ['telefono'],
};

@Injectable()
export class RechazarNulosPipe implements PipeTransform {
    transform(value: unknown, metadata: ArgumentMetadata) {
        if (metadata.type !== 'body' || typeof value !== 'object' || value === null || Array.isArray(value)) {
            return value;
        }
        const permitidos = ACEPTAN_NULL[metadata.metatype?.name ?? ''] ?? [];
        const conNull = Object.entries(value)
            .filter(([campo, valor]) => valor === null && !permitidos.includes(campo))
            .map(([campo]) => campo);
        if (conNull.length > 0) {
            throw new BadRequestException(conNull.map((campo) => `El campo ${campo} no puede venir vacío (null)`));
        }
        return value;
    }
}
