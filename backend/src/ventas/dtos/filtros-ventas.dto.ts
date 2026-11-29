import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { EsId } from '../../utils/validaciones';

/*
    Los filtros llegan en la URL (?idEvento=5&estado=Usado&pagina=2): todo
    llega como texto. Estas transformaciones se aplican ANTES de validar:
    un filtro vacío ("") pasa a ser "sin filtro" (undefined) y los números
    se convierten. Un valor como "abc" queda NaN y lo rechaza @IsInt.
*/
const aNumero = ({ value }: { value: unknown }) =>
    value === '' || value === undefined || value === null ? undefined : Number(value);

const aTexto = ({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const limpio = value.trim();
    return limpio === '' ? undefined : limpio;
};

// Los estados de un ticket que cuentan como venta. Asignado no: hasta la rendición no se sabe si el local lo vendió
export const ESTADOS_VENDIDOS = ['Vendido', 'Usado', 'Reembolsado'] as const;
export type EstadoVendido = (typeof ESTADOS_VENDIDOS)[number];

// Online: comprado en la web. Puerta: boletería de la jornada. Local: vendido por un punto de venta y ya rendido
export const CANALES = ['Online', 'Puerta', 'Local'] as const;
export type Canal = (typeof CANALES)[number];

export const ESTADOS_ORDEN = ['Pendiente', 'Aprobada', 'Fallida', 'Cancelada'] as const;

// Cuántas filas por página: suficiente para revisar, sin traer miles de tickets de una vez
export const POR_PAGINA = 25;

class FiltrosBase {
    @Transform(aNumero)
    @EsId()
    idEvento!: number;

    @IsOptional()
    @Transform(aNumero)
    @IsInt()
    @Min(1)
    // Un número de página gigante haría que la base saltee más filas de las que puede contar (500)
    @Max(1_000_000, { message: 'La página no es válida' })
    pagina?: number;

    // Número de ticket u orden, código QR, nombre, DNI o email del comprador
    @IsOptional()
    @Transform(aTexto)
    @IsString()
    @MaxLength(100)
    buscar?: string;
}

export class FiltrosTicketsVendidosDto extends FiltrosBase {
    @IsOptional()
    @Transform(aNumero)
    @EsId()
    idJornada?: number;

    // El lote (Entrada)
    @IsOptional()
    @Transform(aNumero)
    @EsId()
    idEntrada?: number;

    @IsOptional()
    @Transform(aTexto)
    @IsIn(ESTADOS_VENDIDOS)
    estado?: EstadoVendido;

    @IsOptional()
    @Transform(aTexto)
    @IsIn(CANALES)
    canal?: Canal;
}

export class FiltrosOrdenesDto extends FiltrosBase {
    @IsOptional()
    @Transform(aTexto)
    @IsIn(ESTADOS_ORDEN)
    estado?: (typeof ESTADOS_ORDEN)[number];

    // "si": ya salió el mail; "no": nunca salió (hay que reenviarlas)
    @IsOptional()
    @Transform(aTexto)
    @IsIn(['si', 'no'])
    mail?: 'si' | 'no';

    // Pagos que no dieron entradas: los que faltan devolver o los ya devueltos
    @IsOptional()
    @Transform(aTexto)
    @IsIn(['aDevolver', 'devuelto'])
    pago?: 'aDevolver' | 'devuelto';
}
