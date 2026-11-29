import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ComprasService } from './compras.service';

const CADA_MS = 60 * 1000;
// Los pagos tardíos son raros y cada orden cancelada es una consulta a Mercado Pago: alcanza con mirar cada tanto
const CADA_TARDIOS_MS = 15 * 60 * 1000;

/*
    Las revisiones automáticas de las compras online, mientras el backend está
    andando:
    - cada un minuto, resuelve las reservas vencidas que esperaban el pago
      (ver ComprasService.resolverReservasVencidas);
    - cada quince, busca pagos que hayan entrado en compras ya canceladas
      (ver ComprasService.revisarPagosTardios).

    OnModuleInit y OnModuleDestroy son avisos de Nest: al arrancar el backend
    se programan los temporizadores (y se hace una primera revisión de cada
    una, por lo que haya pasado mientras estaba apagado) y al cerrarlo se los
    detiene.
*/
@Injectable()
export class ReservasVencidasService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(ReservasVencidasService.name);
    private temporizadores: NodeJS.Timeout[] = [];
    // Si una vuelta tarda más que su intervalo (Mercado Pago lento), la siguiente no se superpone
    private readonly revisando = new Set<string>();

    constructor(private compras: ComprasService) {}

    onModuleInit() {
        const reservas = () => this.revisar('las reservas vencidas', () => this.compras.resolverReservasVencidas());
        const tardios = () => this.revisar('los pagos tardíos', () => this.compras.revisarPagosTardios());
        void reservas();
        void tardios();
        this.temporizadores = [
            setInterval(() => void reservas(), CADA_MS),
            setInterval(() => void tardios(), CADA_TARDIOS_MS),
        ];
    }

    onModuleDestroy() {
        this.temporizadores.forEach((t) => clearInterval(t));
    }

    private async revisar(que: string, tarea: () => Promise<void>) {
        if (this.revisando.has(que)) return;
        this.revisando.add(que);
        try {
            await tarea();
        } catch (err) {
            // Por ejemplo, la base caída: se anota y se vuelve a intentar en la próxima vuelta
            this.logger.error(`No se pudieron revisar ${que}: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
            this.revisando.delete(que);
        }
    }
}
