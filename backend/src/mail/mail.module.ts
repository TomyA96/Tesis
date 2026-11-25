import { Module } from '@nestjs/common';
import { MailService } from './mail.service';

@Module({
    providers: [MailService],
    // Exportado para que otros módulos (compras) puedan inyectarlo
    exports: [MailService],
})
export class MailModule {}
