import { generarQR } from '../../entradas/utils/generarQR';
import { pdfDeTickets } from '../../entradas/utils/pdf-tickets';
import { Correo } from '../../mail/mail.service';

/*
    Arma el mail con las entradas de una compra aprobada:
    - en el cuerpo, cada ticket con su QR (para mostrarlo desde el celular);
    - adjunto, un PDF por cada lote comprado, con una página por ticket (para
      imprimir o guardar). El nombre del archivo dice la fecha y el lote.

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
    // Link a la pantalla de la compra en el sitio (con la clave), por si el cliente no puede abrir los PDF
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

const enArgentina = (fecha: Date, opciones: Intl.DateTimeFormatOptions) =>
    fecha.toLocaleString('es-AR', { ...opciones, timeZone: 'America/Argentina/Buenos_Aires' });

// El nombre del lote, apto para un nombre de archivo: sin barras, puntos ni otros signos
const paraArchivo = (texto: string) =>
    texto.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').slice(0, 50).replace(/^-+|-+$/g, '') || 'lote';

/*
    Un PDF por lote, ordenados por fecha de jornada. El nombre es
    "entradas-orden-fecha-lote.pdf". Si la compra tiene dos jornadas el mismo
    día, se suma la hora. Si aun así dos nombres coinciden, se numeran: dos
    adjuntos con el mismo nombre se pisarían al guardarlos.
*/
const pdfsPorLote = async (idOrden: number, tickets: TicketMail[]) => {
    const porLote = new Map<number, TicketMail[]>();
    for (const ticket of tickets) {
        porLote.set(ticket.idEntrada, [...(porLote.get(ticket.idEntrada) ?? []), ticket]);
    }
    const lotes = [...porLote.values()].sort(
        (a, b) => a[0].fechaHoraInicio.getTime() - b[0].fechaHoraInicio.getTime() || a[0].idEntrada - b[0].idEntrada,
    );

    // "05-12": se completa con ceros a mano porque sin el año el formato local no siempre los pone
    const dia = (fecha: Date) =>
        enArgentina(fecha, { day: 'numeric', month: 'numeric' }).split('/').map((parte) => parte.padStart(2, '0')).join('-');
    // Un lote es de una sola jornada: el horario de inicio distingue las del mismo día
    const diasRepetidos = new Set(
        lotes
            .map((l) => l[0].fechaHoraInicio)
            .filter((fecha, _, todas) => todas.some((otra) => dia(otra) === dia(fecha) && otra.getTime() !== fecha.getTime()))
            .map(dia),
    );

    const usados = new Set<string>();
    const nombres = lotes.map(([primero]) => {
        const fecha = primero.fechaHoraInicio;
        const hora = diasRepetidos.has(dia(fecha))
            ? `-${enArgentina(fecha, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).replace(':', '')}hs`
            : '';
        const base = `entradas-${idOrden}-${dia(fecha)}${hora}-${paraArchivo(primero.entrada)}`;
        let nombre = base;
        for (let n = 2; usados.has(nombre.toLowerCase()); n++) nombre = `${base}-${n}`;
        usados.add(nombre.toLowerCase());
        return `${nombre}.pdf`;
    });

    return Promise.all(
        lotes.map(async (delLote, i) => ({
            filename: nombres[i],
            content: await pdfDeTickets(
                { evento: delLote[0].evento, descripcion: delLote[0].entrada, fechaJornada: delLote[0].fechaHoraInicio },
                delLote,
            ),
            contentType: 'application/pdf',
        })),
    );
};

export const armarMailEntradas = async (datos: DatosMailEntradas): Promise<Correo> => {
    const qrs = await Promise.all(datos.tickets.map((ticket) => generarQR(ticket.codigoQR)));

    const pdfs = await pdfsPorLote(datos.idOrden, datos.tickets);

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
            Mostrá el QR de cada una en la puerta, desde el celular o impreso. También van en ${pdfs.length === 1 ? 'el PDF adjunto' : 'los PDF adjuntos, uno por cada tipo de entrada y jornada'}.</p>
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
            ...pdfs,
        ],
    };
};
