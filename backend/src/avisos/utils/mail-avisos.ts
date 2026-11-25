import { Correo } from '../../mail/mail.service';

/*
    Los mails de aviso al comprador online cuando una jornada de su compra
    se suspende o se cancela. Uno por compra (si un evento suspende varias
    jornadas, van todas en el mismo mail).
*/

export type JornadaAviso = { nombre: string | null; fechaHoraInicio: Date };

export type DatosAviso = {
    idOrden: number;
    nombreCliente: string;
    email: string;
    evento: string;
    jornadas: JornadaAviso[];
};

// Lo que escribió otra persona (nombre del cliente, del evento) no se mete crudo en el HTML
const escapar = (texto: string) =>
    texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const fechaYHora = (fecha: Date) =>
    fecha.toLocaleString('es-AR', {
        weekday: 'long',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: 'America/Argentina/Buenos_Aires',
    });

const listaJornadas = (jornadas: JornadaAviso[]) =>
    `<ul>${jornadas.map((j) => `<li>${j.nombre ? `<strong>${escapar(j.nombre)}</strong> — ` : ''}${fechaYHora(j.fechaHoraInicio)}</li>`).join('')}</ul>`;

const plantilla = (titulo: string, cuerpo: string) => `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#222">
        <h2>${titulo}</h2>
        ${cuerpo}
        <p style="color:#777;font-size:12px;margin-top:24px">Este mail se envió automáticamente: no hace falta responderlo.</p>
    </div>`;

const boton = (url: string, texto: string) =>
    `<p style="text-align:center;margin:24px 0">
        <a href="${escapar(url)}" style="background:#2563eb;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:bold">${texto}</a>
    </p>`;

/*
    Suspensión: la jornada no se hace en su fecha, pero puede reprogramarse.
    Si tiene entradas pagas sin usar, puede pedir la devolución (si quiere)
    desde el link: urlDevolucion. Si no (eran gratuitas), no va el link.
*/
export const armarMailSuspension = (datos: DatosAviso & { urlDevolucion: string | null }): Correo => ({
    para: datos.email,
    asunto: `Se suspendió ${datos.evento}`,
    html: plantilla(
        `Se suspendió ${escapar(datos.evento)}`,
        `<p>Hola ${escapar(datos.nombreCliente)}:</p>
        <p>Te avisamos que se suspendió${datos.jornadas.length > 1 ? 'ron' : ''} ${datos.jornadas.length > 1 ? 'estas jornadas' : 'esta jornada'} de tu compra (orden #${datos.idOrden}):</p>
        ${listaJornadas(datos.jornadas)}
        <p><strong>Si se reprograma, tus entradas siguen valiendo para la nueva fecha</strong>, aunque ya hayas entrado. Te vamos a avisar.</p>
        ${datos.urlDevolucion
            ? `<p>Si preferís que te devolvamos la plata, podés pedirlo desde acá:</p>${boton(datos.urlDevolucion, 'Pedir la devolución')}
               <p style="color:#555;font-size:13px">La devolución es opcional. Si la pedís, tus entradas dejan de servir para entrar una vez que se apruebe.</p>`
            : ''}`,
    ),
});

/*
    Reprogramación: la jornada suspendida tiene fecha nueva. Las entradas
    siguen valiendo (también las de quien ya había entrado). Si pidió la
    devolución y todavía está pendiente, se le aclara que sigue en curso.
*/
export const armarMailReprogramacion = (
    datos: DatosAviso & { fechaAnterior: Date; devolucionesPendientes: number },
): Correo => ({
    para: datos.email,
    asunto: `Nueva fecha para ${datos.evento}`,
    html: plantilla(
        `${escapar(datos.evento)} tiene nueva fecha`,
        `<p>Hola ${escapar(datos.nombreCliente)}:</p>
        <p>La jornada que se había suspendido de tu compra (orden #${datos.idOrden}) ya tiene nueva fecha:</p>
        <p style="color:#777;text-decoration:line-through">${fechaYHora(datos.fechaAnterior)}</p>
        ${listaJornadas(datos.jornadas)}
        <p><strong>Tus entradas siguen valiendo para la nueva fecha</strong>: usá las mismas (el mismo QR). Si ya habías entrado el día que se suspendió, podés volver a entrar.</p>
        ${datos.devolucionesPendientes > 0
            ? `<p>Ya pediste la devolución de ${datos.devolucionesPendientes} entrada(s): ese pedido sigue en curso y te vamos a contactar. Si preferís usarlas en la nueva fecha, avisanos.</p>`
            : ''}`,
    ),
});

/*
    Cancelación: la jornada no se va a hacer. Las entradas pagas ya quedaron
    con la devolución pendiente (se generó sola al cancelar).
*/
export const armarMailCancelacion = (datos: DatosAviso & { montoADevolver: string | null }): Correo => ({
    para: datos.email,
    asunto: `Se canceló ${datos.evento}`,
    html: plantilla(
        `Se canceló ${escapar(datos.evento)}`,
        `<p>Hola ${escapar(datos.nombreCliente)}:</p>
        <p>Lamentamos avisarte que se canceló${datos.jornadas.length > 1 ? 'ron' : ''} ${datos.jornadas.length > 1 ? 'estas jornadas' : 'esta jornada'} de tu compra (orden #${datos.idOrden}):</p>
        ${listaJornadas(datos.jornadas)}
        ${datos.montoADevolver
            ? `<p><strong>La devolución de ${datos.montoADevolver} ya quedó registrada</strong>: no tenés que hacer nada. Nos vamos a comunicar con vos para devolverte la plata.</p>`
            : '<p>Tus entradas eran gratuitas, así que no hay nada para devolver.</p>'}`,
    ),
});
