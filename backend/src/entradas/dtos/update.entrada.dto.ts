import { IsOptional, IsString, IsNumber, Min, Max, IsInt, IsNotEmpty, MaxLength } from "class-validator";
import { Transform } from "class-transformer";
import { limpiarTexto } from "../../jornadas/dtos/create.jornada.dto";
import { HastaDosDecimales, MAX_MONTO } from "../../utils/validaciones";


export class UpdateEntradaDto {
    @IsOptional()
    @Transform(limpiarTexto)
    @IsString()
    @IsNotEmpty()
    @MaxLength(100, { message: 'El nombre del lote no puede superar los 100 caracteres' })
    descripcion?: string;

    @IsOptional()
    @IsNumber({}, { message: 'El precio tiene que ser un número' })
    @HastaDosDecimales({ message: 'El precio puede tener hasta 2 decimales' })
    @Min(0, { message: 'El precio no puede ser negativo' })
    // Mismo tope que la boletería: más que esto no entra en la base (y daba un error 500)
    @Max(MAX_MONTO, { message: 'El precio no puede superar los $100.000.000' })
    precio?: number;

    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(100_000, { message: 'La cantidad no puede superar los 100.000 tickets' })
    cantidad?: number;
}