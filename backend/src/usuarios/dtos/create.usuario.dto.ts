import { EstadoUsuario } from '@prisma/client';
import { ArrayUnique, IsArray, IsEnum, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { EsId, NoSuperaBytesDeContrasena } from '../../utils/validaciones';
import { limpiarTexto } from '../../utils/texto';

/*
    El nombre de usuario se guarda sin espacios en los extremos y siempre en
    minúsculas: así "Juan" y "juan" no pueden ser dos cuentas distintas, y el
    login no distingue mayúsculas. Si no es texto lo deja igual, para que la
    regla de tipo sea la que lo rechace.
*/
export const normalizarUsuario = ({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value;


// Letras (sin ñ ni tildes), números, punto, guion y guion bajo, con al menos una letra o número: "juan.perez" sí, "..." no
export const FORMATO_USUARIO = /^(?=.*[a-z0-9])[a-z0-9._-]{3,30}$/;


export class CreateUsuarioDto {
    @Transform(normalizarUsuario)
    @IsString({ message: 'El usuario tiene que ser texto' })
    @Matches(FORMATO_USUARIO, {
        message: 'El usuario debe tener entre 3 y 30 caracteres: letras, números, punto, guion o guion bajo, con al menos una letra o número (sin espacios, ñ ni tildes)',
    })
    usuario!: string

    @Transform(limpiarTexto)
    @IsString({ message: 'El nombre completo tiene que ser texto' })
    @IsNotEmpty({ message: 'Ingresá el nombre completo' })
    @MinLength(3, { message: 'El nombre completo debe tener al menos 3 caracteres' })
    @MaxLength(100, { message: 'El nombre completo no puede superar los 100 caracteres' })
    nombre!: string

    // Se guarda tal cual se escribe (no se recorta). Los espacios entre palabras valen; solo espacios, no
    @IsString({ message: 'La contraseña tiene que ser texto' })
    @MinLength(6, { message: 'La contraseña debe tener al menos 6 caracteres' })
    @NoSuperaBytesDeContrasena()
    @Matches(/\S/, { message: 'La contraseña no puede ser solo espacios' })
    password!: string

    @IsOptional()
    @IsEnum(EstadoUsuario, { message: 'El estado debe ser Activo, Inactivo o Bloqueado' })
    estado?: EstadoUsuario;

    @IsOptional()
    @IsArray({ message: 'Los perfiles tienen que venir en una lista' })
    @ArrayUnique({ message: 'No se puede repetir un perfil' })
    @EsId({ each: true, message: 'Cada perfil tiene que indicarse con su id (un número)' })   // each: true valida cada elemento del array
    idPerfiles?: number[]
}