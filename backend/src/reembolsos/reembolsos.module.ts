import { Module } from '@nestjs/common';
import { ReembolsosController } from './reembolsos.controller';
import { DevolucionesController } from './devoluciones.controller';
import { ReembolsosService } from './reembolsos.service';

@Module({
  // ReembolsosController: el panel (con permiso). DevolucionesController: lo público del comprador
  controllers: [ReembolsosController, DevolucionesController],
  providers: [ReembolsosService]
})
export class ReembolsosModule {}
