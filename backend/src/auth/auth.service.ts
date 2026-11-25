import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService} from '@nestjs/jwt';

import * as bcrypt from 'bcrypt'
import { LoginDto } from './dtos/login.dto';
import { UsuariosService } from '../usuarios/usuarios.service';
import { PrismaService } from '../prisma/prisma.service';
import { registrarAuditoria } from '../auditorias/registrar';

// Al usuario siempre se le dice lo mismo (no se le cuenta si el usuario existe); en la auditoría queda el motivo real
const CREDENCIALES_INCORRECTAS = 'Credenciales incorrectas';

@Injectable()
export class AuthService {
    constructor(
        private prisma: PrismaService,
        private userService: UsuariosService,
        private jwtService: JwtService
    ) {}

    /*
        Todo intento de ingreso queda en la auditoría, salga bien o mal, con el
        nombre de usuario que se escribió (usuarioIngresado): así se puede ver
        cuántas veces se intentó entrar a una cuenta y desde dónde.
    */
    private registrarFallido(usuarioIngresado: string, motivo: string, idUsuario: number | null) {
        return registrarAuditoria(this.prisma, {
            codigo: 'sesion.ingresoFallido',
            exito: false,
            descripcion: motivo,
            idUsuario,
            usuarioIngresado,
            tabla: idUsuario ? 'Usuarios' : undefined,
            idRegistro: idUsuario ?? undefined,
        });
    }

    async login(data: LoginDto) {
        //Busco si existe el usuario
        const user = await this.prisma.usuario.findFirst({
            where: { usuario: data.usuario, eliminado: false },
            // El único lugar que lee la contraseña: la conexión la oculta en todas las demás consultas (ver PrismaService)
            omit: { password: false },
            include: { _count: { select: { perfiles: true } }}
        })

        if (!user){
            await this.registrarFallido(data.usuario, 'Usuario inexistente', null);
            throw new UnauthorizedException(CREDENCIALES_INCORRECTAS)
        }

        if (user.estado !== 'Activo'){
            await this.registrarFallido(data.usuario, `Usuario ${user.estado.toLowerCase()}`, user.id);
            throw new UnauthorizedException(CREDENCIALES_INCORRECTAS)
        }

        const verifyPassword = await bcrypt.compare(data.password, user.password)

        if (!verifyPassword){
            await this.registrarFallido(data.usuario, 'Contraseña incorrecta', user.id);
            throw new UnauthorizedException(CREDENCIALES_INCORRECTAS)
        }

        if (user._count.perfiles === 0){
            await this.registrarFallido(data.usuario, 'Usuario sin perfiles asignados', user.id);
            throw new ForbiddenException('Usuario no tiene perfiles asignados')
        }

        // El último acceso y el registro del ingreso van juntos
        await this.prisma.$transaction(async (tx) => {
            await tx.usuario.update({ where: { id: user.id }, data: { ultimoAcceso: new Date() } });
            await registrarAuditoria(tx, {
                codigo: 'sesion.ingreso',
                descripcion: 'Inició sesión',
                idUsuario: user.id,
                usuarioIngresado: data.usuario,
                tabla: 'Usuarios',
                idRegistro: user.id,
            });
        });

        const payload = {sub: user.id, usuario: user.usuario }
        const token = this.jwtService.sign(payload)

        return {
            token,
            user:{
                id: user.id,
                nombre: user.nombre,
                usuario: user.usuario
            }
        }
    }

    /*
        El cierre de sesión queda en la auditoría. El token sigue siendo válido
        hasta que vence (es un JWT sin lista en el servidor): lo que se hace acá
        es dejar asentado quién cerró y cuándo; el navegador descarta el token.
    */
    async logout(id: number) {
        const user = await this.userService.findOne(id);
        await registrarAuditoria(this.prisma, {
            codigo: 'sesion.cierre',
            descripcion: 'Cerró sesión',
            idUsuario: id,
            usuarioIngresado: user?.usuario,
            tabla: 'Usuarios',
            idRegistro: id,
        });
        return { ok: true };
    }

    async getMe(id: number): Promise<{user: {id: number, nombre: string, usuario: string}, permissions: string[]}> {
        const [user, permissions] = await Promise.all([
            this.userService.findOne(id),
            this.userService.getPermissionsUser(id)
        ])


        if (!user){
            throw new UnauthorizedException('Usuario no encontrado')
        }

        return {
            user:{
                id: user.id,
                nombre: user.nombre,
                usuario: user.usuario
            },
            permissions
        }
    }
}
