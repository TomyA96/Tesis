import { Transform } from 'class-transformer';
import { IsDate, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { EsId, FECHA_INVALIDA, HastaDosDecimales, MAX_MONTO, textoADia } from '../../utils/validaciones';
import { limpiarTexto } from '../../utils/texto';

// Mismo criterio que UpdateIngresoDto, con proveedor en lugar de fuente
export class UpdateGastoDto {
    @IsOptional()
    @EsId()
    idRubro?: number;

    @IsOptional()
    @EsId()
    idProveedor?: number;

    @IsOptional()
    // Solo el día "AAAA-MM-DD", y que exista (ver textoADia)
    @Transform(textoADia)
    @IsDate({ message: FECHA_INVALIDA })
    fecha?: Date;

    @IsOptional()
    @IsNumber({}, { message: 'El monto tiene que ser un número' })
    @HastaDosDecimales({ message: 'El monto puede tener hasta 2 decimales' })
    @Min(0.01, { message: 'El monto tiene que ser mayor a 0' })
    @Max(MAX_MONTO, { message: 'El monto no puede superar los $100.000.000' })
    monto?: number;

    @IsOptional()
    @Transform(limpiarTexto)
    @IsString({ message: 'El número de factura tiene que ser texto' })
    @MaxLength(50, { message: 'El número de factura no puede superar los 50 caracteres' })
    nroFactura?: string | null;

    @IsOptional()
    @Transform(limpiarTexto)
    @IsString({ message: 'La descripción tiene que ser texto' })
    @MaxLength(200, { message: 'La descripción no puede superar los 200 caracteres' })
    descripcion?: string | null;
}
