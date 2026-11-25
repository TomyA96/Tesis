import { IsEnum, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { EstadoPuntoVenta } from '@prisma/client';
import { limpiarTexto } from '../../utils/texto';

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

    // Solo números, espacios, guiones, paréntesis y "+": "(03442) 15-123456", "+54 9 3442 123456"
    @IsOptional()
    @Transform(limpiarTexto)
    @IsString({ message: 'El teléfono tiene que ser texto' })
    @MaxLength(30, { message: 'El teléfono no puede superar los 30 caracteres' })
    @Matches(/^[0-9+()\-\s]*$/, { message: 'El teléfono solo puede tener números, espacios, guiones, paréntesis y +' })
    telefono?: string;

    // Si no viene, el service lo crea como Activo (mismo criterio que proveedores)
    @IsOptional()
    @IsEnum(EstadoPuntoVenta, { message: 'El estado debe ser Activo o Inactivo' })
    estado?: EstadoPuntoVenta;
}
