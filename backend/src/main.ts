import 'dotenv/config'
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { errorDeValidacion } from './utils/mensajes-validacion';
import { FiltroErrores } from './utils/filtro-errores';
import { RechazarNulosPipe } from './utils/rechazar-nulos.pipe';
import { RechazarDatosRarosPipe } from './utils/rechazar-datos-raros.pipe';
import { PrismaService } from './prisma/prisma.service';
import { frontendUrl, proxiesDeConfianza } from './utils/configuracion';
import { join } from 'path';
import { NestExpressApplication } from '@nestjs/platform-express';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Con un servidor intermedio delante, la IP del usuario viene en una cabecera (ver utils/configuracion.ts)
  app.set('trust proxy', proxiesDeConfianza());

  app.enableCors({
    // Solo se aceptan pedidos de la página del sistema: FRONTEND_URL del .env (ver utils/configuracion.ts)
    origin: frontendUrl(),
  });

  app.useGlobalPipes(new RechazarDatosRarosPipe(), new RechazarNulosPipe(), new ValidationPipe({
    whitelist: true,              // elimina campos no declarados en el DTO
    forbidNonWhitelisted: true,    // rechaza el request si vienen campos extra
    transform: true,
    exceptionFactory: errorDeValidacion, // mensajes en castellano (ver utils/mensajes-validacion.ts)
  }));

  // Los errores que arma Nest en inglés salen en castellano, y los inesperados sin detalles internos (ver utils/filtro-errores.ts)
  // (también registra en la auditoría los accesos denegados: por eso recibe la conexión a la base)
  app.useGlobalFilters(new FiltroErrores(app.get(PrismaService)));

  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/uploads',
    // El navegador usa el tipo que declara el servidor (según la extensión) y no intenta adivinar otro por el contenido
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  });

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
