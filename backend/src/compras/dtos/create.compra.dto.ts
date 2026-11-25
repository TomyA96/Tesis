import { Transform, Type } from "class-transformer";
import {
    ArrayNotEmpty, IsArray, IsEmail, IsInt, IsNotEmpty, IsOptional,
    IsString, Matches, Max, MaxLength, Min, ValidateNested,
} from "class-validator";
import { EsId } from '../../utils/validaciones';
// Quita espacios de los extremos y repetidos; si no es texto lo deja igual para que
// la regla de tipo (IsString, IsEmail...) sea la que lo rechace.
import { limpiarTexto } from '../../utils/texto';

// Una entrada de la compra: qué tipo de entrada y cuántas. El precio NO viene
// acá: lo calcula el backend a partir de la entrada guardada en la base.
// (El tope de 10 por entrada repite el de MAX_POR_COMPRA del frontend.)
class EntradaCompraDto {
    @EsId()
    idEntrada!: number;

    @IsInt()
    @Min(1)
    @Max(10)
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
    @Transform(limpiarTexto)
    @IsString()
    @MaxLength(30, { message: "El teléfono no puede superar los 30 caracteres" })
    @Matches(/^[0-9+()\-\s]*$/, { message: "El teléfono solo puede tener números, espacios, guiones, paréntesis y +" })
    telefono?: string;
}

export class CreateCompraDto {
    @EsId()
    idEvento!: number;

    @IsArray()
    @ArrayNotEmpty()
    @ValidateNested({ each: true })
    @Type(() => EntradaCompraDto)
    entradas!: EntradaCompraDto[];

    @ValidateNested()
    @Type(() => CompradorDto)
    comprador!: CompradorDto;
}
