import { IsString, IsOptional, IsArray, ArrayMinSize, ValidateNested, IsNotEmpty, MaxLength } from "class-validator";
import { Transform, Type } from "class-transformer";
import { CreateJornadaDto, limpiarTexto } from "../../jornadas/dtos/create.jornada.dto";

export class CreateEventoDto {
    @Transform(limpiarTexto)
    @IsString()
    @IsNotEmpty()
    nombre!: string;

    // Espacio de sobra para contar el evento, pero con un tope
    @IsOptional()
    @Transform(limpiarTexto)
    @IsString()
    @MaxLength(1000, { message: 'La descripción no puede superar los 1000 caracteres' })
    descripcion?: string;

    @IsArray()
    @ArrayMinSize(1)
    // Valida cada elemento con las reglas de CreateJornadaDto; Type indica qué clase instanciar
    @ValidateNested({ each: true })
    @Type(() => CreateJornadaDto)
    jornadas!: CreateJornadaDto[];
}
