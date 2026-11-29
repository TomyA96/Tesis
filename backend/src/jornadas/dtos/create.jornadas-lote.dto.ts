import { ArrayMinSize, IsArray, IsObject, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { CreateJornadaDto } from "./create.jornada.dto";

// Varias jornadas para agregar de una vez a un evento ya creado
export class CreateJornadasLoteDto {
    @IsArray()
    @ArrayMinSize(1)
    // Cada elemento se valida con las reglas de CreateJornadaDto
    @ValidateNested({ each: true })
    @IsObject({ each: true, message: 'Cada jornada tiene que venir con sus datos' })
    @Type(() => CreateJornadaDto)
    jornadas!: CreateJornadaDto[];
}
