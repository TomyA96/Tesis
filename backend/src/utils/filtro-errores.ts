import { ArgumentsHost, Catch, ExceptionFilter, ForbiddenException, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { registrarAuditoria } from '../auditorias/registrar';
import { Prisma } from '@prisma/client';

/*
    Filtro global de errores: Nest lo pasa por acá antes de mandar cualquier
    respuesta de error (se registra en main.ts con app.useGlobalFilters).

    Los mensajes de nuestro código ya están en castellano y se mandan tal
    cual. Lo que se traduce son los que arma Nest (o una librería que usa)
    por su cuenta, en inglés, porque no pasan por nuestro código:
    - un error inesperado (un bug, la base caída): "Internal server error";
    - una imagen demasiado grande: "File too large";
    - una ruta que no existe: "Cannot GET /algo";
    - un body que no es JSON válido: "Unexpected end of JSON input"...;
    - un body de más de 100 KB: "request entity too large".

    Los errores inesperados se anotan completos en la consola del backend
    (para quien lo mantiene), pero al usuario solo le llega un mensaje
    genérico: el detalle (tablas, consultas, archivos) le contaría a un
    atacante cómo está hecho el sistema por dentro.
*/

export const MENSAJE_ERROR_INESPERADO =
    'Ocurrió un error inesperado. Si se repite, avisale al administrador del sistema.';

export const MENSAJE_MUCHA_DEMANDA = 'Hay mucha demanda en este momento. Probá de nuevo en unos segundos.';

// Todas las conexiones a la base estaban ocupadas y no se liberó ninguna a tiempo: no se llegó a hacer nada
const sinConexionLibre = (error: unknown) =>
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2028' && error.message.includes('Unable to start a transaction');

// Por código de estado: el mensaje que reemplaza al de Nest, y el nombre del error
const POR_ESTADO: Record<number, { mensaje: string; error: string }> = {
    [HttpStatus.BAD_REQUEST]: { mensaje: 'Los datos enviados no tienen un formato válido', error: 'Solicitud inválida' },
    [HttpStatus.UNAUTHORIZED]: { mensaje: 'Sesión inválida: volvé a iniciar sesión', error: 'No autorizado' },
    [HttpStatus.FORBIDDEN]: { mensaje: 'No tenés permiso para hacer esto', error: 'Prohibido' },
    [HttpStatus.NOT_FOUND]: { mensaje: 'La dirección pedida no existe', error: 'No encontrado' },
    [HttpStatus.PAYLOAD_TOO_LARGE]: { mensaje: 'Los datos enviados son demasiado grandes', error: 'Demasiado grande' },
    [HttpStatus.INTERNAL_SERVER_ERROR]: { mensaje: MENSAJE_ERROR_INESPERADO, error: 'Error interno' },
};

// Mensajes en inglés que no tienen que ver con el código de estado (se buscan por su texto)
const POR_TEXTO: { patron: RegExp; mensaje: string }[] = [
    { patron: /^File too large$/, mensaje: 'La imagen no puede superar los 5 MB' },
    { patron: /^Unexpected field$|^Too many files$/, mensaje: 'Se puede subir una sola imagen por vez' },
];

/*
    ¿El mensaje lo armó Nest (en inglés) o es nuestro? Los de Nest son los
    nombres por defecto de cada error ("Not Found", "Forbidden resource"...),
    "Cannot GET /ruta", los de lectura del JSON y los de subida de archivos.
    Los nuestros nunca tienen esas formas.
*/
const DE_NEST = [
    /^Cannot (GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD) /,
    /JSON/,
    /^request entity too large$/,
    /^(Bad Request|Unauthorized|Forbidden|Forbidden resource|Not Found|Payload Too Large|Internal Server Error|Internal server error)$/,
];

const traducir = (estado: number, mensaje: unknown): string | undefined => {
    if (typeof mensaje !== 'string') return undefined; // una lista: son los de validación, ya traducidos
    const porTexto = POR_TEXTO.find((t) => t.patron.test(mensaje));
    if (porTexto) return porTexto.mensaje;
    if (DE_NEST.some((patron) => patron.test(mensaje))) return POR_ESTADO[estado]?.mensaje;
    return undefined;
};

@Catch()
export class FiltroErrores implements ExceptionFilter {
    private readonly logger = new Logger('Errores');

    constructor(private prisma: PrismaService) {}

    /*
        Acceso denegado (403) de alguien logueado: queda en la auditoría.
        Abarca los dos casos: no tener el permiso de la ruta (PermissionsGuard)
        y las reglas que lo prohíben (editar a alguien con más permisos,
        borrar a un administrador...). Se registra aparte del cambio que se
        intentó, que no se hizo.
    */
    private registrarAccesoDenegado(request: Request & { user?: { sub?: number } }, mensaje: unknown) {
        const idUsuario = request.user?.sub;
        if (!idUsuario) return;
        const motivo = Array.isArray(mensaje) ? mensaje.join('. ') : String(mensaje);
        registrarAuditoria(this.prisma, {
            codigo: 'acceso.denegado',
            exito: false,
            descripcion: `${request.method} ${request.originalUrl}: ${motivo}`,
            idUsuario,
        }).catch((err: unknown) => this.logger.error(`No se pudo registrar el acceso denegado: ${String(err)}`));
    }

    catch(exception: unknown, host: ArgumentsHost) {
        const respuesta = host.switchToHttp().getResponse<Response>();

        if (exception instanceof ForbiddenException) {
            const cuerpo = exception.getResponse();
            this.registrarAccesoDenegado(
                host.switchToHttp().getRequest(),
                typeof cuerpo === 'string' ? cuerpo : (cuerpo as { message?: unknown }).message,
            );
        }

        /*
            La librería que lee el JSON (body-parser) avisa con su propio tipo de
            error, que trae el código (413 si es demasiado grande). No es un bug:
            se responde con ese código y el mensaje traducido.
        */
        const estadoDeLibreria = (exception as { status?: unknown })?.status;
        if (!(exception instanceof HttpException) && typeof estadoDeLibreria === 'number' && estadoDeLibreria >= 400 && estadoDeLibreria < 500) {
            respuesta.status(estadoDeLibreria).json({
                statusCode: estadoDeLibreria,
                message: POR_ESTADO[estadoDeLibreria]?.mensaje ?? POR_ESTADO[HttpStatus.BAD_REQUEST].mensaje,
                error: POR_ESTADO[estadoDeLibreria]?.error ?? 'Error',
            });
            return;
        }

        // No es un bug: se avisa que reintente (503). En la consola va una línea, no el detalle de cada una
        if (sinConexionLibre(exception)) {
            this.logger.warn('Mucha demanda: una operación no consiguió conexión a la base a tiempo');
            respuesta.status(HttpStatus.SERVICE_UNAVAILABLE).json({
                statusCode: HttpStatus.SERVICE_UNAVAILABLE,
                message: MENSAJE_MUCHA_DEMANDA,
                error: 'Servicio ocupado',
            });
            return;
        }

        // Un error que no es de Nest (un bug, Prisma, la base caída): se anota completo y al usuario le llega el genérico
        if (!(exception instanceof HttpException)) {
            this.logger.error(exception instanceof Error ? (exception.stack ?? exception.message) : String(exception));
            respuesta.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
                statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
                message: MENSAJE_ERROR_INESPERADO,
                error: POR_ESTADO[HttpStatus.INTERNAL_SERVER_ERROR].error,
            });
            return;
        }

        const estado = exception.getStatus();
        const cuerpo = exception.getResponse();
        const mensajeOriginal = typeof cuerpo === 'string' ? cuerpo : (cuerpo as { message?: unknown }).message;
        const traducido = traducir(estado, mensajeOriginal);

        if (traducido === undefined) {
            // Ya es nuestro (en castellano): sale igual que antes
            respuesta.status(estado).json(typeof cuerpo === 'string' ? { statusCode: estado, message: cuerpo } : cuerpo);
            return;
        }
        respuesta.status(estado).json({
            statusCode: estado,
            message: traducido,
            error: POR_ESTADO[estado]?.error ?? 'Error',
        });
    }
}
