import { IsArray, IsEnum, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { TipoComision } from '@prisma/client';
import { EsId, HastaDosDecimales, MAX_MONTO } from '../../utils/validaciones';

export class CreateRendicionDto {
    @EsId()
    idEvento!: number;

    @EsId()
    idPuntoVenta!: number;

    /*
        Viajan los ids de los vendidos (no "los que le quedan"): si mientras
        se armaba la rendición alguien le asignó más tickets al local, esos
        nuevos no se cuentan como vendidos sin que nadie los haya visto.
    */
    @IsArray()
    @EsId({ each: true })
    idsVendidos!: number[];

    // Los que el local devuelve: se anulan
    @IsArray()
    @EsId({ each: true })
    idsDevueltos!: number[];

    @IsEnum(TipoComision, { message: 'La comisión tiene que ser Ninguna, Porcentaje o MontoFijo' })
    tipoComision!: TipoComision;

    // El porcentaje (Porcentaje) o el monto (MontoFijo). Con Ninguna no se manda.
    @IsOptional()
    @IsNumber({}, { message: 'La comisión tiene que ser un número' })
    @HastaDosDecimales({ message: 'La comisión puede tener hasta 2 decimales' })
    @Min(0, { message: 'La comisión no puede ser negativa' })
    @Max(MAX_MONTO, { message: 'La comisión no puede superar los $100.000.000' })
    valorComision?: number;

    // Plata: hasta 2 decimales y el mismo tope que los precios
    @IsNumber({}, { message: 'Ingresá el monto que entregó el local' })
    @HastaDosDecimales({ message: 'El monto recibido puede tener hasta 2 decimales' })
    @Min(0, { message: 'El monto recibido no puede ser negativo' })
    @Max(MAX_MONTO, { message: 'El monto recibido no puede superar los $100.000.000' })
    montoRecibido!: number;

    @IsOptional()
    @IsString()
    @MaxLength(500)
    observacion?: string;
}
