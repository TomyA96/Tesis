import { ArrayNotEmpty, IsArray } from 'class-validator';
import { EsId } from '../../utils/validaciones';

// Los tickets elegidos en la pantalla (uno, varios o un rango: al backend siempre le llegan los ids)
export class IdsTicketsDto {
    @IsArray()
    @ArrayNotEmpty({ message: 'Elegí al menos un ticket' })
    @EsId({ each: true })
    idsTickets!: number[];
}

export class AsignarTicketsDto extends IdsTicketsDto {
    @EsId({ message: 'Elegí el punto de venta' })
    idPuntoVenta!: number;
}
