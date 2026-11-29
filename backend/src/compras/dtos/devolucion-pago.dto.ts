import { IsEnum } from 'class-validator';
import { MedioDevolucion } from '@prisma/client';

// Registrar que se devolvió un pago que no dio entradas: solo cómo se devolvió
export class DevolucionPagoDto {
    @IsEnum(MedioDevolucion, { message: 'Elegí cómo se devuelve la plata: Mercado Pago, efectivo o transferencia' })
    medio!: MedioDevolucion;
}
