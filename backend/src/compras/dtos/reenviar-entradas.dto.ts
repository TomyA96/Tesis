import { Transform } from 'class-transformer';
import { IsEmail, IsOptional } from 'class-validator';
import { normalizarEmail } from '../../utils/texto';

/*
    Reenviar las entradas de una compra desde el panel. Sin email se mandan
    al que ya tiene el cliente (no le llegó, se le borró). Con email, se
    corrige el del cliente y se mandan ahí (lo había escrito mal).
*/
export class ReenviarEntradasDto {
    @IsOptional()
    @Transform(normalizarEmail)
    @IsEmail()
    email?: string;
}
