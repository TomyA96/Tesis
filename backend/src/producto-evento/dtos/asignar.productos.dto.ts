import { IsArray } from 'class-validator';
import { EsId } from '../../utils/validaciones';

/*
    La lista completa de productos que tiene que quedar asignada al evento.
    Puede venir vacía: es la forma de dejar el evento sin productos.
*/
export class AsignarProductosDto {
    @IsArray()
    @EsId({ each: true })
    idsProductos!: number[];
}
