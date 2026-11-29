import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsInt, IsOptional, IsString, Max, MaxLength, Min, IsObject, ValidateNested } from 'class-validator';
import { EsId } from '../../utils/validaciones';

// Cuántos tickets de un lote se le dan al local: se toman los que están en mano, de número más bajo
export class ItemEntregaDto {
    @EsId()
    idEntrada!: number;

    @IsInt()
    @Min(1, { message: 'La cantidad de cada lote tiene que ser al menos 1' })
    @Max(100_000, { message: 'La cantidad de cada lote no puede superar los 100.000 tickets' })
    cantidad!: number;
}

export class CreateEntregaDto {
    @EsId()
    idEvento!: number;

    @EsId()
    idPuntoVenta!: number;

    @IsArray()
    @ArrayNotEmpty({ message: 'Cargá la cantidad en al menos un lote' })
    @ValidateNested({ each: true })
    @IsObject({ each: true, message: 'Cada lote de la entrega tiene que indicar su id y su cantidad' })
    @Type(() => ItemEntregaDto)
    items!: ItemEntregaDto[];

    @IsOptional()
    @IsString()
    @MaxLength(500)
    observacion?: string;
}
