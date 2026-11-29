import { Transform, Type } from "class-transformer";
import {
    ArrayNotEmpty, IsArray, IsEmail, IsInt, IsNotEmpty, IsOptional,
    IsString, Matches, Max, MaxLength, Min, IsObject, ValidateNested,
} from "class-validator";
import { EsId, EsTelefono } from '../../utils/validaciones';
import { MAX_POR_JORNADA, TOPE_POR_JORNADA } from '../utils/limites';
// Quita espacios de los extremos y repetidos; si no es texto lo deja igual para que
// la regla de tipo (IsString, IsEmail...) sea la que lo rechace.
import { limpiarTexto, limpiarTelefono } from '../../utils/texto';

// Una entrada de la compra: qué tipo de entrada y cuántas. El precio NO viene
// acá: lo calcula el backend a partir de la entrada guardada en la base.
// (El tope se controla además sumando los lotes de cada jornada, ver el servicio.)
class EntradaCompraDto {
    @EsId()
    idEntrada!: number;

    @IsInt()
    @Min(1)
    @Max(MAX_POR_JORNADA, { message: TOPE_POR_JORNADA })
    cantidad!: number;
}

class CompradorDto {
    @Transform(limpiarTexto)
    @IsString()
    @IsNotEmpty()
    @MaxLength(100, { message: "El nombre no puede superar los 100 caracteres" })
    nombre!: string;

    // 7 u 8 dígitos, sin puntos (mismo criterio que el formulario del frontend).
    @Transform(limpiarTexto)
    @Matches(/^\d{7,8}$/, { message: "El DNI debe tener 7 u 8 números, sin puntos" })
    dni!: string;

    // Se guarda en minúsculas y sin espacios.
    @Transform(({ value }) => (typeof value === "string" ? value.trim().toLowerCase() : value))
    @IsEmail()
    email!: string;

    @IsOptional()
    @Transform(limpiarTelefono)
    @EsTelefono()
    telefono?: string;
}

export class CreateCompraDto {
    @EsId()
    idEvento!: number;

    @IsArray()
    @ArrayNotEmpty()
    @ValidateNested({ each: true })
    @IsObject({ each: true, message: 'Cada entrada de la compra tiene que indicar su id y su cantidad' })
    @Type(() => EntradaCompraDto)
    entradas!: EntradaCompraDto[];

    @ValidateNested()
    @IsObject({ message: 'Faltan los datos del comprador' })
    @Type(() => CompradorDto)
    comprador!: CompradorDto;
}
