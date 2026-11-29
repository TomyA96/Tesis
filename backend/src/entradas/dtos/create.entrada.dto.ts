import { IsInt, IsString, IsNumber, IsBoolean, Min, Max, IsNotEmpty, MaxLength } from "class-validator";
import { Transform } from "class-transformer";
import { limpiarTexto } from "../../jornadas/dtos/create.jornada.dto";
import { EsId, HastaDosDecimales, MAX_MONTO } from '../../utils/validaciones';


export class CreateEntradaDto {

    @EsId()
    idJornada!: number;

    // Se recortan los espacios antes de validar: "   " llega vacío y se rechaza
    @Transform(limpiarTexto)
    @IsString()
    @IsNotEmpty()
    @MaxLength(100, { message: 'El nombre del lote no puede superar los 100 caracteres' })
    descripcion!: string;


    @IsNumber({}, { message: 'El precio tiene que ser un número' })
    @HastaDosDecimales({ message: 'El precio puede tener hasta 2 decimales' })
    @Min(0, { message: 'El precio no puede ser negativo' })
    // Mismo tope que la boletería: más que esto no entra en la base (y daba un error 500)
    @Max(MAX_MONTO, { message: 'El precio no puede superar los $100.000.000' })
    precio!: number;

    @IsBoolean()
    esFisica!: boolean;

    // Obligatoria para los dos tipos: es la cantidad de tickets que se crean
    // al publicar (online) o imprimir (física) el lote. Tope: la capacidad máxima de una jornada
    @IsInt()
    @Min(1)
    @Max(100_000, { message: 'La cantidad no puede superar los 100.000 tickets' })
    cantidad!: number;
}
