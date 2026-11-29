import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

/*
    El año de una consulta: un número entero de cuatro cifras. Si no viene,
    está vacío o es otra cosa, responde 400 con un mensaje en castellano (el
    ParseIntPipe de Nest lo daba en inglés, y "anio=" vacío pasaba como 0).

    El valor puede llegar ya como número: el ValidationPipe global lo
    convierte antes (lo que no es un número queda NaN, y el vacío, 0).

    Uso: @Query('anio', ParseAnioPipe) anio: number
*/
@Injectable()
export class ParseAnioPipe implements PipeTransform<unknown, number> {
    transform(value: unknown): number {
        const anio = Number(value);
        if (!Number.isInteger(anio) || anio < 1000 || anio > 9999) {
            throw new BadRequestException('El año tiene que ser un número de 4 cifras');
        }
        return anio;
    }
}
