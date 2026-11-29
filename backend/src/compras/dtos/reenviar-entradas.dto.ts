import { Transform } from 'class-transformer';
import { IsEmail, IsOptional } from 'class-validator';
import { normalizarEmail } from '../../utils/texto';

/*
    Reenviar las entradas de una compra desde el panel. Sin email se mandan
    al email de la compra (no le llegó, se le borró). Con email, se
    corrige el de esa compra y se mandan ahí (lo había escrito mal).
*/
export class ReenviarEntradasDto {
    @IsOptional()
    @Transform(normalizarEmail)
    @IsEmail()
    email?: string;
}
