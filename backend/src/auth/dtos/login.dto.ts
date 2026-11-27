import { IsString, IsNotEmpty, NotContains } from "class-validator";
import { Transform } from "class-transformer";
import { normalizarUsuario } from "../../usuarios/dtos/create.usuario.dto";

// El carácter nulo (código 0): la base de datos no lo admite en un texto
const NULO = String.fromCharCode(0);

export class LoginDto {
    // Igual que al crearlo: sin espacios en los extremos y en minúsculas ("Admin" entra como "admin")
    @Transform(normalizarUsuario)
    @IsString({ message: 'El usuario tiene que ser texto' })
    @IsNotEmpty({ message: 'Ingresá el usuario' })
    // Sin esto, la búsqueda del usuario fallaba en la base y la respuesta era un 500
    @NotContains(NULO, { message: 'El usuario tiene caracteres no válidos' })
    usuario!: string;
    @IsString({ message: 'La contraseña tiene que ser texto' })
    @IsNotEmpty({ message: 'Ingresá la contraseña' })
    password!:string;
}