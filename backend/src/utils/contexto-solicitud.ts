import { Injectable, NestMiddleware } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';
import type { NextFunction, Request, Response } from 'express';

/*
    Datos de la solicitud que se está atendiendo (quién la hizo y desde qué
    IP), disponibles en cualquier parte del backend sin pasarlos de función
    en función.

    El problema que resuelve: la auditoría se escribe adentro de los
    servicios (en la misma transacción que el cambio), pero el usuario que
    hizo el pedido lo conoce el controlador (request.user). Para que cada
    servicio lo reciba habría que agregar un parámetro "idUsuario" a decenas
    de funciones solo para pasárselo a la auditoría.

    AsyncLocalStorage (de Node) guarda un valor que acompaña a una solicitud
    a lo largo de todo su recorrido, incluso a través de los await: cada
    pedido tiene el suyo, aunque el servidor atienda muchos a la vez.
    - El middleware lo crea al llegar el pedido, con la IP.
    - El AuthGuard le agrega el id del usuario cuando valida el token.
    - registrarAuditoria (auditorias/registrar.ts) lo lee.
*/
type Contexto = { idUsuario?: number; ip?: string };

const almacen = new AsyncLocalStorage<Contexto>();

export const contextoSolicitud = (): Contexto | undefined => almacen.getStore();

@Injectable()
export class ContextoSolicitudMiddleware implements NestMiddleware {
    use(request: Request, _response: Response, next: NextFunction) {
        almacen.run({ ip: request.ip }, next);
    }
}
