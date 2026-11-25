import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { limpiarTexto } from '../../utils/texto';
import { HastaDosDecimales, MAX_MONTO, textoANumero } from '../../utils/validaciones';
import { EstadoProducto, TipoProducto } from '@prisma/client';

export class CreateProductoDto {
    // Se recortan los espacios antes de validar (y antes de comparar con los productos que ya existen)
    @Transform(limpiarTexto)
    @IsString({ message: 'El nombre del producto tiene que ser texto' })
    @IsNotEmpty({ message: 'Ingresá el nombre del producto' })
    @MinLength(3, { message: 'El nombre del producto debe tener al menos 3 caracteres' })
    @MaxLength(100, { message: 'El nombre del producto no puede superar los 100 caracteres' })
    nombre!: string;

    @IsEnum(TipoProducto, { message: 'El tipo debe ser Comida o Bebida' })
    tipo!: TipoProducto;

    /*
        Hasta 2 decimales porque es plata. textoANumero convierte el valor por
        si llega como texto ("1500"), pero no inventa números: true o "" se
        rechazan (con @Type(() => Number), true pasaba como 1).
    */
    @Transform(textoANumero)
    @IsNumber({}, { message: 'El precio tiene que ser un número' })
    @HastaDosDecimales({ message: 'El precio puede tener hasta 2 decimales' })
    @Min(0, { message: 'El precio no puede ser negativo' })
    @Max(MAX_MONTO, { message: 'El precio no puede superar los $100.000.000' })
    precio!: number;

    // Si no viene, el service lo crea como Disponible.
    @IsOptional()
    @IsEnum(EstadoProducto, { message: 'El estado debe ser Disponible o Descontinuado' })
    estado?: EstadoProducto;
}
