import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/*
    En la boletería y en el buffet el precio lo pone el backend, pero la
    pantalla manda además el total que está mostrando. Si ya no coincide es
    que alguien cambió un precio mientras tanto: no se registra una venta por
    un importe distinto al que vio quien cobra. El total esperado solo se
    compara, nunca se guarda.

    La pantalla reconoce este rechazo por cómo empieza el mensaje.
*/
export const exigirMismoTotal = (total: Prisma.Decimal, totalEsperado: number) => {
    // A centavos: sumando decimales, la pantalla puede mandar 0.30000000000000004 por 0.30
    if (!total.toDecimalPlaces(2).equals(new Prisma.Decimal(totalEsperado).toDecimalPlaces(2))) {
        throw new ConflictException('El precio cambió y la venta no se registró. Revisá el total y volvé a registrarla');
    }
};
