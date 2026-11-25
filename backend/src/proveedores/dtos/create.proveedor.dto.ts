import {
    ArrayNotEmpty,
    IsArray,
    IsEmail,
    IsEnum,
    IsNotEmpty,
    IsOptional,
    IsString,
    MinLength,
    MaxLength,
    ArrayUnique,
    Matches,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { limpiarTexto, normalizarEmail } from '../../utils/texto';
import { EstadoProveedor } from '@prisma/client';
import { EsId } from '../../utils/validaciones';

export class CreateProveedorDto {
    // Se recortan los espacios antes de validar (y antes de comparar con los que ya existen)
    @Transform(limpiarTexto)
    @IsString({ message: 'El nombre tiene que ser texto' })
    @IsNotEmpty({ message: 'Ingresá el nombre del proveedor' })
    @MinLength(3, { message: 'El nombre del proveedor debe tener al menos 3 caracteres' })
    @MaxLength(100, { message: 'El nombre no puede superar los 100 caracteres' })
    nombre!: string;

    // Sin espacios y en minúsculas: "AUDIO@x.com" y "audio@x.com" son el mismo email
    @Transform(normalizarEmail)
    @IsOptional()
    @IsEmail({}, { message: 'El email no tiene un formato válido' })
    email?: string;

    // Mismas reglas que el teléfono de un punto de venta
    @IsOptional()
    @Transform(limpiarTexto)
    @IsString({ message: 'El teléfono tiene que ser texto' })
    @MaxLength(30, { message: 'El teléfono no puede superar los 30 caracteres' })
    @Matches(/^[0-9+()\-\s]*$/, { message: 'El teléfono solo puede tener números, espacios, guiones, paréntesis y +' })
    telefono?: string;

    /*
        El estado es opcional: si no viene, el service lo crea como Activo.
        No lo pedimos en el formulario de alta porque un proveedor nuevo
        siempre nace activo — bloquearlo es una acción posterior.
    */
    @IsOptional()
    @IsEnum(EstadoProveedor, { message: 'El estado debe ser Activo o Bloqueado' })
    estado?: EstadoProveedor;

    /*
        Mismo criterio que los permisos de un perfil: un proveedor sin rubro no
        sirve para nada (no sabríamos contra qué imputar sus movimientos), así
        que exigimos al menos uno.
    */
    @IsArray({ message: 'Los rubros tienen que venir en una lista' })
    @ArrayNotEmpty({ message: 'Debe seleccionar al menos un rubro' })
    @ArrayUnique({ message: 'No se puede repetir un rubro' })
    @EsId({ each: true, message: 'Cada rubro tiene que indicarse con su id (un número)' })
    idsRubros!: number[];
}
