import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

export type Adjunto = {
    filename: string;
    content: Buffer;
    contentType?: string;
    // Con cid, el adjunto es una imagen que el HTML muestra con <img src="cid:...">
    cid?: string;
};

export type Correo = {
    para: string;
    asunto: string;
    html: string;
    adjuntos?: Adjunto[];
};

/*
    El único lugar del sistema que sabe mandar mails. Habla SMTP con
    nodemailer: el servidor (Gmail, el de la facultad, el que sea) sale del
    .env. Si mañana se cambia a otro proveedor, se toca solo este archivo.

    Variables:
    - SMTP_HOST, SMTP_PORT: el servidor (Gmail: smtp.gmail.com y 465).
    - SMTP_USER, SMTP_PASS: la cuenta. Con Gmail, SMTP_PASS es una
      "contraseña de aplicación", no la contraseña de la cuenta.
    - MAIL_FROM: el remitente que ve el cliente, por ejemplo
      "Eventos <micuenta@gmail.com>". Si falta, se usa SMTP_USER.

    Para probar sin una cuenta real se puede usar Ethereal (smtp.ethereal.email,
    puerto 587): los mails no se entregan y se ven en https://ethereal.email.
*/
@Injectable()
export class MailService {
    private readonly logger = new Logger(MailService.name);
    // El "transporte": la conexión ya configurada al servidor. Se arma una vez y se reutiliza.
    private readonly transporte: nodemailer.Transporter | null;

    constructor() {
        const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
        if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
            // Sin servidor configurado el backend arranca igual: solo no se mandan mails
            this.logger.warn('Faltan SMTP_HOST, SMTP_USER o SMTP_PASS: no se van a enviar mails');
            this.transporte = null;
            return;
        }
        const puerto = Number(SMTP_PORT ?? 465);
        this.transporte = nodemailer.createTransport({
            host: SMTP_HOST,
            port: puerto,
            // 465 cifra desde el primer byte; 587 arranca sin cifrar y cambia a cifrado (STARTTLS)
            secure: puerto === 465,
            auth: { user: SMTP_USER, pass: SMTP_PASS },
        });
    }

    // Lanza un error si no se pudo enviar: quien llama decide si eso corta lo que estaba haciendo o no
    async enviar(correo: Correo) {
        if (!this.transporte) {
            throw new ServiceUnavailableException('El envío de mails no está configurado en el servidor');
        }
        const enviado = await this.transporte.sendMail({
            from: process.env.MAIL_FROM || process.env.SMTP_USER,
            to: correo.para,
            subject: correo.asunto,
            html: correo.html,
            attachments: correo.adjuntos,
        });
        /*
            Con Ethereal (el servidor de PRUEBA, ver .env) el mail no le llega a
            nadie: queda guardado allá. getTestMessageUrl devuelve el link para
            verlo en el navegador tal como lo recibiría el cliente. Con un
            servidor real (Gmail) devuelve false y no se muestra nada.
        */
        const vistaPrevia = nodemailer.getTestMessageUrl(enviado);
        if (vistaPrevia) {
            this.logger.log(`Mail de prueba "${correo.asunto}" para ${correo.para}: ${vistaPrevia}`);
        }
    }
}
