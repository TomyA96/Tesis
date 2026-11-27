import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { MODULOS, type Modulo } from '../acciones';
import { EsDiaExistente, EsId } from '../../utils/validaciones';

/*
    Los filtros llegan en la URL (?modulo=Seguridad&exito=no&pagina=2): todo
    es texto. Un filtro vacío ("") cuenta como no puesto.
*/
const vacioAUndefined = ({ value }: { value: unknown }) => (value === '' ? undefined : value);
const aNumero = ({ value }: { value: unknown }) => (value === '' || value === undefined ? undefined : Number(value));
const aTexto = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);

export const POR_PAGINA_AUDITORIA = 25;

export class FiltrosAuditoriaDto {
    // Usuario que hizo la acción
    @IsOptional()
    @Transform(aNumero)
    @EsId()
    idUsuario?: number;

    @IsOptional()
    @Transform(vacioAUndefined)
    @IsIn(MODULOS, { message: 'El área no es válida' })
    modulo?: Modulo;

    // "si": solo las que salieron bien; "no": solo los fracasos (logins fallidos y accesos denegados)
    @IsOptional()
    @Transform(vacioAUndefined)
    @IsIn(['si', 'no'], { message: 'El resultado tiene que ser "si" o "no"' })
    exito?: 'si' | 'no';

    // Rango de días (hora argentina), "AAAA-MM-DD"
    @IsOptional()
    @Transform(vacioAUndefined)
    @EsDiaExistente({ message: 'La fecha "desde" tiene que ser un día que exista, con el formato AAAA-MM-DD' })
    desde?: string;

    @IsOptional()
    @Transform(vacioAUndefined)
    @EsDiaExistente({ message: 'La fecha "hasta" tiene que ser un día que exista, con el formato AAAA-MM-DD' })
    hasta?: string;

    // Busca en el detalle, en el usuario (nombre o usuario) y en el usuario que se escribió en un login
    @IsOptional()
    @Transform(aTexto)
    @IsString()
    @MaxLength(100)
    buscar?: string;

    @IsOptional()
    @Transform(aNumero)
    @IsInt()
    @Min(1)
    @Max(1_000_000, { message: 'La página no es válida' })
    pagina?: number;
}
