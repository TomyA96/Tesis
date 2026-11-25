import { ArgumentMetadata, BadRequestException, Injectable, ParseIntPipe } from '@nestjs/common';
import { MAX_ID } from './validaciones';

/*
    Convierte un id de la URL (o de la query) a número, y si no es un número
    entero responde 400 con un mensaje en castellano. Es el ParseIntPipe de
    Nest con otro mensaje: sin esto, "/eventos/abc" llegaba al servicio como
    NaN, Prisma lo rechazaba y la respuesta era un 500.

    Además revisa el rango: un id va de 1 a MAX_ID (lo más grande que entra
    en la columna). "/eventos/99999999999" es un número, pero ninguna fila
    puede tener ese id; sin este control Prisma lo rechazaba con un 500.

    Uso: @Param('id', ParseIdPipe) id: number
*/
const NO_ES_NUMERO = 'El id tiene que ser un número';

const validarRango = (id: number) => {
    if (id < 1 || id > MAX_ID) {
        throw new BadRequestException('El id no es válido');
    }
    return id;
};

@Injectable()
export class ParseIdPipe extends ParseIntPipe {
    constructor() {
        super({ exceptionFactory: () => new BadRequestException(NO_ES_NUMERO) });
    }

    async transform(value: string, metadata: ArgumentMetadata): Promise<number> {
        return validarRango(await super.transform(value, metadata));
    }
}

/*
    Igual, para un id que puede no venir (un filtro opcional de la query):
    ausente queda undefined; presente tiene que ser un número válido.
*/
@Injectable()
export class ParseIdOpcionalPipe extends ParseIntPipe {
    constructor() {
        super({ optional: true, exceptionFactory: () => new BadRequestException(NO_ES_NUMERO) });
    }

    async transform(value: string, metadata: ArgumentMetadata): Promise<number> {
        const id = await super.transform(value, metadata);
        return id === undefined || id === null ? id : validarRango(id);
    }
}
