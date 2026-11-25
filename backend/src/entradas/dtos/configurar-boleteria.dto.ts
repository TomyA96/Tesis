import { ArrayMinSize, ArrayUnique, IsArray, IsNumber, Max, Min } from "class-validator";
import { EsId, HastaDosDecimales, MAX_MONTO } from '../../utils/validaciones';

/*
    Configurar la boletería: solo el precio y en qué jornadas. El nombre
    ("General Boletería") y el tipo los pone el sistema, y no hay cantidad:
    los tickets se crean a medida que se venden en la puerta.
*/
export class ConfigurarBoleteriaDto {
    @IsArray()
    @ArrayMinSize(1, { message: "Elegí al menos una jornada" })
    @ArrayUnique()
    @EsId({ each: true })
    idsJornadas!: number[];

    @IsNumber({}, { message: "El precio tiene que ser un número" })
    @HastaDosDecimales({ message: "El precio puede tener hasta 2 decimales" })
    @Min(0, { message: "El precio no puede ser negativo" })
    @Max(MAX_MONTO, { message: "El precio no puede superar los $100.000.000" })
    precio!: number;
}
