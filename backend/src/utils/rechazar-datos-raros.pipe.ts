import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

/*
    Rechaza dos cosas que ninguna pantalla manda y que terminaban en un 500:

    - el carácter nulo (código 0) en algún texto: la base (PostgreSQL) no lo
      admite, así que la validación lo dejaba pasar y la consulta fallaba;
    - datos anidados sin límite (una lista dentro de otra miles de veces): el
      ValidationPipe los recorre llamándose a sí mismo y se desbordaba.

    Corre antes de las demás validaciones (ver main.ts) y mira el body, los
    parámetros de la dirección y los de la consulta.
*/
const CARACTER_NULO = String.fromCharCode(0);
// Los pedidos del sistema no pasan de unos pocos niveles
const MAXIMO_DE_NIVELES = 20;

// Se recorre sin recursión, para que este control no pueda desbordarse
const revisar = (raiz: unknown) => {
    const pendientes: { valor: unknown; nivel: number }[] = [{ valor: raiz, nivel: 0 }];
    while (pendientes.length > 0) {
        const { valor, nivel } = pendientes.pop()!;
        if (typeof valor === 'string' && valor.includes(CARACTER_NULO)) {
            throw new BadRequestException('El texto contiene un carácter no permitido');
        }
        if (typeof valor !== 'object' || valor === null) continue;
        if (nivel >= MAXIMO_DE_NIVELES) {
            throw new BadRequestException('Los datos enviados no tienen un formato válido');
        }
        // De a uno: pasar una lista enorme como argumentos de push también desborda la pila
        for (const interno of Object.values(valor)) pendientes.push({ valor: interno, nivel: nivel + 1 });
    }
};

@Injectable()
export class RechazarDatosRarosPipe implements PipeTransform {
    transform(value: unknown, metadata: ArgumentMetadata) {
        // 'custom' son datos que arma el propio backend (el archivo subido, el usuario): no se revisan
        if (metadata.type !== 'custom') revisar(value);
        return value;
    }
}
