import { Module } from '@nestjs/common';
import { JornadasController } from './jornadas.controller';
import { JornadasService } from './jornadas.service';
import { AvisosModule } from '../avisos/avisos.module';

@Module({
  imports: [AvisosModule],
  controllers: [JornadasController],
  providers: [JornadasService],
  exports: [JornadasService]
})
export class JornadasModule {}
