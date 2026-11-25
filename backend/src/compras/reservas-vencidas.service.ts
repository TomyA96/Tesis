import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ComprasService } from './compras.service';

const CADA_MS = 60 * 1000;

/*
    La revisión automática de las compras online que quedaron esperando el
    pago: mientras el backend está andando, cada un minuto resuelve las
    reservas vencidas (ver ComprasService.resolverReservasVencidas).

    OnModuleInit y OnModuleDestroy son avisos de Nest: al arrancar el backend
    se programa el temporizador (y se hace una primera revisión, por las que
    vencieron mientras estaba apagado) y al cerrarlo se lo detiene.
*/
@Injectable()
export class ReservasVencidasService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(ReservasVencidasService.name);
    private temporizador?: NodeJS.Timeout;
    // Si una vuelta tarda más de un minuto (Mercado Pago lento), la siguiente no se superpone
    private revisando = false;

    constructor(private compras: ComprasService) {}

    onModuleInit() {
        void this.revisar();
        this.temporizador = setInterval(() => void this.revisar(), CADA_MS);
    }

    onModuleDestroy() {
        clearInterval(this.temporizador);
    }

    private async revisar() {
        if (this.revisando) return;
        this.revisando = true;
        try {
            await this.compras.resolverReservasVencidas();
        } catch (err) {
            // Por ejemplo, la base caída: se anota y se vuelve a intentar en la próxima vuelta
            this.logger.error(`No se pudieron revisar las reservas vencidas: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
            this.revisando = false;
        }
    }
}
