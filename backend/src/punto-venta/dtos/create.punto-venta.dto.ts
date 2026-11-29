import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { EstadoPuntoVenta } from '@prisma/client';
import { limpiarTexto, limpiarTelefono } from '../../utils/texto';
import { EsTelefono } from '../../utils/validaciones';

/*
    Mismo criterio que proveedores: los textos se recortan ANTES de validar,
    así "   " queda vacío (y se rechaza) y "  Kiosco  " se guarda "Kiosco".
    Al editar valen las mismas reglas (UpdatePuntoVentaDto usa PartialType):
    el nombre se puede omitir, pero si viene no puede quedar vacío.
*/
export class CreatePuntoVentaDto {
    @Transform(limpiarTexto)
    @IsString({ message: 'El nombre tiene que ser texto' })
    @IsNotEmpty({ message: 'Ingresá el nombre del punto de venta' })
    @MinLength(3, { message: 'El nombre del punto de venta debe tener al menos 3 caracteres' })
    @MaxLength(100, { message: 'El nombre no puede superar los 100 caracteres' })
    nombre!: string;

    @IsOptional()
    @Transform(limpiarTelefono)
    @EsTelefono()
    telefono?: string;

    // Si no viene, el service lo crea como Activo (mismo criterio que proveedores)
    @IsOptional()
    @IsEnum(EstadoPuntoVenta, { message: 'El estado debe ser Activo o Inactivo' })
    estado?: EstadoPuntoVenta;
}
