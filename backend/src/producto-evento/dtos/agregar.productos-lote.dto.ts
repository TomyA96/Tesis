import { ArrayNotEmpty, ArrayUnique, IsArray } from 'class-validator';
import { EsId } from '../../utils/validaciones';

// Los mismos productos para agregar a la lista de varios eventos de una vez
export class AgregarProductosLoteDto {
    @IsArray({ message: 'Los eventos tienen que venir en una lista' })
    @ArrayNotEmpty({ message: 'Elegí al menos un evento' })
    @ArrayUnique({ message: 'No se puede repetir un evento' })
    @EsId({ each: true, message: 'Cada evento tiene que indicarse con su id (un número)' })
    idsEventos!: number[];

    @IsArray({ message: 'Los productos tienen que venir en una lista' })
    @ArrayNotEmpty({ message: 'Elegí al menos un producto' })
    @ArrayUnique({ message: 'No se puede repetir un producto' })
    @EsId({ each: true, message: 'Cada producto tiene que indicarse con su id (un número)' })
    idsProductos!: number[];
}
