import { generarQR } from '../../entradas/utils/generarQR';
import { LotePdf, pdfDeLotes } from '../../entradas/utils/pdf-tickets';
import { Correo } from '../../mail/mail.service';

/*
    Arma el mail con las entradas de una compra aprobada:
    - en el cuerpo, cada ticket con su QR (para mostrarlo desde el celular);
    - adjunto, un PDF con una página por ticket (para imprimir o guardar).

    El QR NO se guarda: se vuelve a dibujar acá a partir del codigoQR del
    ticket, así que un reenvío manda exactamente el mismo QR que el primer mail.

    Las imágenes van como adjuntos "inline" (con cid) y no como data URL
    (base64 dentro del <img>): Gmail y otros clientes de correo bloquean esas.
*/
export type TicketMail = {
    id: number;
    numero: string;
    codigoQR: string;
    idEntrada: number;
    entrada: string;
    evento: string;
    // Las jornadas pueden no tener nombre: entonces solo se muestra la fecha
    jornada: string | null;
    fechaHoraInicio: Date;
    direccion: string;
};

export type DatosMailEntradas = {
    idOrden: number;
    nombreCliente: string;
    email: string;
    // Link a la pantalla de la compra en el sitio (con la clave), por si el cliente no puede abrir el PDF
    urlCompra: string;
    tickets: TicketMail[];
};

// Lo que escribió otra persona (nombre del cliente, del evento) no se mete crudo en el HTML
const escapar = (texto: string) =>
    texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const fechaYHora = (fecha: Date) =>
    fecha.toLocaleString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: 'America/Argentina/Buenos_Aires',
    });

export const armarMailEntradas = async (datos: DatosMailEntradas): Promise<Correo> => {
    const qrs = await Promise.all(datos.tickets.map((ticket) => generarQR(ticket.codigoQR)));

    // El PDF agrupa los tickets por lote: cada página lleva el nombre y la fecha del suyo
    const lotes = new Map<number, LotePdf>();
    for (const ticket of datos.tickets) {
        const lote = lotes.get(ticket.idEntrada) ?? {
            datos: { evento: ticket.evento, descripcion: ticket.entrada, fechaJornada: ticket.fechaHoraInicio },
            tickets: [],
        };
        lote.tickets.push({ numero: ticket.numero, codigoQR: ticket.codigoQR });
        lotes.set(ticket.idEntrada, lote);
    }
    const pdf = await pdfDeLotes([...lotes.values()]);

    const evento = datos.tickets[0]?.evento ?? 'tu evento';

    const tarjetas = datos.tickets
        .map((ticket, i) => `
            <div style="border:1px solid #ddd;border-radius:8px;padding:16px;margin:16px 0;text-align:center">
                <div style="font-size:16px;font-weight:bold">${escapar(ticket.entrada)} · #${escapar(ticket.numero)}</div>
                <div style="color:#555">${ticket.jornada ? `${escapar(ticket.jornada)} — ` : ''}${fechaYHora(ticket.fechaHoraInicio)}</div>
                <div style="color:#555">${escapar(ticket.direccion)}</div>
                <img src="cid:qr-${ticket.id}" alt="Código QR de la entrada ${i + 1}" width="220" height="220" style="margin-top:12px" />
            </div>`)
        .join('');

    const html = `
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#222">
            <h2>¡Gracias por tu compra, ${escapar(datos.nombreCliente)}!</h2>
            <p>Estas son tus entradas para <strong>${escapar(evento)}</strong> (orden #${datos.idOrden}).
            Mostrá el QR de cada una en la puerta, desde el celular o impreso. También van en el PDF adjunto.</p>
            <p style="color:#a00">Cada QR sirve para un solo ingreso: no lo compartas.</p>
            ${tarjetas}
            <p>Si no ves los QR, podés abrir tus entradas en <a href="${escapar(datos.urlCompra)}">este enlace</a>.</p>
        </div>`;

    return {
        para: datos.email,
        asunto: `Tus entradas para ${evento}`,
        html,
        adjuntos: [
            ...datos.tickets.map((ticket, i) => ({
                filename: `qr-${ticket.numero}.png`,
                content: qrs[i],
                contentType: 'image/png',
                cid: `qr-${ticket.id}`,
            })),
            { filename: `entradas-orden-${datos.idOrden}.pdf`, content: pdf, contentType: 'application/pdf' },
        ],
    };
};
