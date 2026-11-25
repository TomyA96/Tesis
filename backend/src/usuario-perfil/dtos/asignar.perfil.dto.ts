import { EsId } from '../../utils/validaciones';

// Asignarle un perfil a un usuario: los dos ids tienen que ser números enteros
export class AsignarPerfilDto {
    @EsId({ message: 'El usuario tiene que indicarse con su id (un número)' })
    idUsuario!: number;

    @EsId({ message: 'El perfil tiene que indicarse con su id (un número)' })
    idPerfil!: number;
}
