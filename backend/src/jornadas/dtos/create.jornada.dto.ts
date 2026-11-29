import { IsDate, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { Transform, Type } from "class-transformer";
import { limpiarTexto } from "../../utils/texto";

/*
    limpiarTexto quita los espacios de los extremos (y los repetidos) ANTES de
    validar: así "   " llega vacío a IsNotEmpty y se rechaza. Se re-exporta
    porque eventos y entradas lo importan desde acá.
*/
export { limpiarTexto };

export class CreateJornadaDto {
    @IsOptional()
    @Transform(limpiarTexto)
    @IsString()
    @MaxLength(100)
    nombre?: string;

    @Transform(limpiarTexto)
    @IsString()
    @IsNotEmpty()
    @MaxLength(200, { message: 'La dirección no puede superar los 200 caracteres' })
    direccion!: string;

    // El JSON manda las fechas como string: Type las convierte a Date antes de validar
    @Type(() => Date)
    @IsDate()
    fechaHoraInicio!: Date;

    @Type(() => Date)
    @IsDate()
    fechaHoraFin!: Date;

    @IsInt()
    @Min(1)
    // Tope razonable: más que esto no entra en la base (y daba un error 500)
    @Max(100_000, { message: 'La capacidad no puede superar las 100.000 personas' })
    capacidad!: number;
}
