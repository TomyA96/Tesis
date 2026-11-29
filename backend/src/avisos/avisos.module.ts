import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { AvisosService } from './avisos.service';

// Avisos por mail a los compradores (suspensión y cancelación de jornadas). Lo usan jornadas, eventos y compras
@Module({
    imports: [MailModule],
    providers: [AvisosService],
    exports: [AvisosService],
})
export class AvisosModule {}
