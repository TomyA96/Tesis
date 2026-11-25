import { applyDecorators } from '@nestjs/common';
import { IsInt, Max, Min, ValidateBy, ValidationOptions } from 'class-validator';

/*
    Validaciones propias que se repiten en muchos DTOs.
*/

/*
    El id más grande que entra en una columna Int de PostgreSQL (2^31 - 1).
    El autoincremento nunca llega ahí; el problema es alguien que escribe a
    mano un número gigante en la URL o en el body: sin este tope, Prisma lo
    rechazaba y la respuesta era un 500 en vez de un 400.
*/
export const MAX_ID = 2_147_483_647;

// Tope para la plata (precios, montos de gastos e ingresos, rendiciones): entra de sobra en la base (Decimal 12,2)
export const MAX_MONTO = 100_000_000;

/*
    Un id del body: entero, de 1 a MAX_ID. Se usa igual que @IsInt
    (acepta { each: true } para listas de ids y un mensaje propio para el
    caso "no es un número").
*/
export function EsId(opciones?: ValidationOptions) {
    const each = opciones?.each;
    const fueraDeRango = ({ property }: { property: string }) => `El campo ${property} no es un id válido`;
    return applyDecorators(
        IsInt(opciones),
        Min(1, { each, message: fueraDeRango }),
        Max(MAX_ID, { each, message: fueraDeRango }),
    );
}

/*
    Plata: un número común (no NaN ni infinito) con hasta 2 decimales.

    Reemplaza a @IsNumber({ maxDecimalPlaces: 2 }), que tiene un error: para
    contar los decimales parte el número por el punto, y un número muy chico
    como 0.0000001 se escribe "1e-7" (sin punto), así que se rompía y la
    respuesta era un 500.

    Acá se cuenta de otra forma: multiplicado por 100 tiene que dar un entero.
    La tolerancia (0.000001) es porque las computadoras guardan los decimales
    con un error mínimo: 19.99 * 100 da 1998.9999999999998, y eso es 1999.
*/
export function HastaDosDecimales(opciones?: ValidationOptions) {
    return ValidateBy(
        {
            name: 'hastaDosDecimales',
            validator: {
                validate: (valor: unknown) =>
                    typeof valor === 'number' &&
                    Number.isFinite(valor) &&
                    Math.abs(Math.round(valor * 100) - valor * 100) < 1e-6,
                defaultMessage: (args) => `El campo ${args?.property ?? ''} tiene que ser un número con hasta 2 decimales`,
            },
        },
        opciones,
    );
}

/*
    Un día sin hora: solo se acepta el texto "AAAA-MM-DD" (lo que manda un
    input date) y tiene que ser un día que exista.

    Antes se convertía con new Date(texto), que tiene dos problemas:
    - Si el día no existe, lo "corrige" solo: "2027-02-30" (28 de febrero
      + 2 días) pasaba a ser el 2 de marzo, sin avisar.
    - Si venía con hora y zona ("2026-11-20T23:30-03:00"), en hora
      universal eso ya es el 21, y se guardaba el 21.

    Acá se arma el día con sus partes en UTC (como se guarda una columna
    de solo fecha) y se revisa que año, mes y día sigan siendo los mismos:
    si JavaScript tuvo que "correrlo", el día no existía. Lo que no es
    válido queda como texto, y @IsDate lo rechaza con "La fecha no es válida".
*/
export const textoADia = ({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!partes) return value;
    const [anio, mes, dia] = partes.slice(1).map(Number);
    const fecha = new Date(Date.UTC(anio, mes - 1, dia));
    const existe = fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia;
    return existe ? fecha : value;
};

export const FECHA_INVALIDA = 'La fecha no es válida: tiene que ser un día que exista, con el formato AAAA-MM-DD';

/*
    Convierte a número solo un texto que ES un número ("1500", "19.99").
    Cualquier otra cosa queda igual, para que la validación la rechace:
    a diferencia de @Type(() => Number), true no se convierte en 1 ni "" en 0.
*/
export const textoANumero = ({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(value) ? Number(value) : value;
