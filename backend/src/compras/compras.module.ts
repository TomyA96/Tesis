import { Module } from '@nestjs/common';
import { ComprasController } from './compras.controller';
import { ComprasService } from './compras.service';
import { ReservasVencidasService } from './reservas-vencidas.service';
import { MercadoPagoModule } from '../mercado-pago/mercado-pago.module';
import { MailModule } from '../mail/mail.module';
import { AvisosModule } from '../avisos/avisos.module';

@Module({
  imports: [MercadoPagoModule, MailModule, AvisosModule],
  controllers: [ComprasController],
  // ReservasVencidasService: revisa cada minuto las compras que quedaron esperando el pago
  providers: [ComprasService, ReservasVencidasService]
})
export class ComprasModule {}
