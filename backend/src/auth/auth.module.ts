import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { AuthGuard } from './guards/auth.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { jwtDuracion, jwtSecret } from '../utils/configuracion';



@Global()
@Module({
  imports:[
    UsuariosModule,
    // Sin JWT_SECRET (o con una muy corta) el backend no arranca: ver utils/configuracion.ts
    JwtModule.register({
      global: true,
      secret: jwtSecret(),
      signOptions: { expiresIn: jwtDuracion() }
    })
  ],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, PermissionsGuard],
  exports: [JwtModule, AuthGuard, PermissionsGuard]
})
export class AuthModule {}
