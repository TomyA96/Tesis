import PDFDocument from 'pdfkit';
import { generarQR } from './generarQR';

/*
    El PDF de tickets: una página cuadrada por ticket con un marco azul, el
    nombre del evento en una franja arriba, el QR, el número con la fecha de
    la jornada y el nombre del lote. Lo usan la impresión de un lote físico
    (todos sus tickets de una vez), la boletería (los de cada venta en puerta)
    y el email de una compra online: el diseño se cambia solo acá.
*/
export type DatosPdfTickets = {
    evento: string;
    // El nombre del lote: "General", "VIP", "General Boletería"...
    descripcion: string;
    // Los tickets de distintas jornadas del mismo evento se distinguen por la fecha impresa
    fechaJornada: Date;
};

// Medidas en puntos: la hoja es cuadrada de 300 (unos 10,6 cm de lado)
const HOJA = 300;
const AZUL = '#2563eb'; // el azul del sistema
// El marco, un poco hacia adentro para que no se pierda al imprimir o cortar
const MARCO = { margen: 8, lado: HOJA - 16, radio: 10, grosor: 4 };
const ALTO_FRANJA = 40;
// Ancho máximo de un texto: el del marco menos un respiro a cada lado
const ANCHO_TEXTO = 260;

/*
    Escribe un texto centrado en un solo renglón. Si no entra en el ancho,
    primero achica la letra (hasta el mínimo) y, si aun así no entra, lo corta
    y le agrega "…": un nombre largo nunca se sale del ticket.
*/
const textoCentrado = (
    doc: PDFKit.PDFDocument,
    texto: string,
    y: number,
    { fuente, tamano, minimo, color = 'black' }: { fuente: string; tamano: number; minimo: number; color?: string },
) => {
    let visible = texto.replace(/\s+/g, ' ');
    let actual = tamano;
    doc.font(fuente).fontSize(actual);
    while (doc.widthOfString(visible) > ANCHO_TEXTO && actual > minimo) {
        doc.fontSize(--actual);
    }
    while (doc.widthOfString(visible) > ANCHO_TEXTO && visible.length > 1) {
        visible = `${visible.slice(0, -2).trimEnd()}…`;
    }
    doc.fillColor(color).text(visible, (HOJA - doc.widthOfString(visible)) / 2, y, { lineBreak: false });
};

// La franja azul de arriba (recortada con las esquinas redondeadas) y el marco que rodea el ticket
const dibujarMarco = (doc: PDFKit.PDFDocument) => {
    const { margen, lado, radio, grosor } = MARCO;
    doc.save();
    doc.roundedRect(margen, margen, lado, lado, radio).clip();
    doc.rect(margen, margen, lado, ALTO_FRANJA).fill(AZUL);
    doc.restore();
    doc.roundedRect(margen, margen, lado, lado, radio).lineWidth(grosor).stroke(AZUL);
};

type TicketPdf = { numero: string; codigoQR: string };

// Un lote con sus tickets. Una compra online puede traer varios (General y VIP, o dos jornadas)
export type LotePdf = { datos: DatosPdfTickets; tickets: TicketPdf[] };

export const pdfDeTickets = (datos: DatosPdfTickets, tickets: TicketPdf[]): Promise<Buffer> =>
    pdfDeLotes([{ datos, tickets }]);

// El mismo PDF, pero con tickets de varios lotes: cada página lleva el nombre y la fecha de su lote
export const pdfDeLotes = async (lotes: LotePdf[]): Promise<Buffer> => {
    const paginas = await Promise.all(
        lotes.flatMap(({ datos, tickets }) =>
            tickets.map(async (ticket) => ({ datos, ticket, qr: await generarQR(ticket.codigoQR) })),
        ),
    );

    const doc = new PDFDocument({ autoFirstPage: false });
    for (const { datos, ticket, qr } of paginas) {
        const fecha = datos.fechaJornada.toLocaleDateString('es-AR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            timeZone: 'America/Argentina/Buenos_Aires',
        });
        doc.addPage({ size: [HOJA, HOJA], margins: { top: 0, bottom: 0, left: 0, right: 0 } });
        dibujarMarco(doc);
        textoCentrado(doc, datos.evento, 22, { fuente: 'Helvetica-Bold', tamano: 18, minimo: 11, color: 'white' });
        // El QR va negro sobre blanco, sin nada detrás: así se lee bien
        const ladoQR = 194;
        doc.image(qr, (HOJA - ladoQR) / 2, 52, { width: ladoQR, height: ladoQR });
        textoCentrado(doc, `#${ticket.numero} - ${fecha}`, 250, { fuente: 'Helvetica-Bold', tamano: 12, minimo: 9 });
        // El lote grande y en azul: en la puerta se distingue rápido un General de un VIP
        textoCentrado(doc, datos.descripcion.toLocaleUpperCase('es-AR'), 266, { fuente: 'Helvetica-Bold', tamano: 13, minimo: 9, color: AZUL });
    }

    return new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        doc.end();
    });
};
