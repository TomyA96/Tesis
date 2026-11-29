import type { JwtSignOptions } from '@nestjs/jwt';

/*
    Variables del .env que el backend necesita sí o sí para arrancar.

    JWT_SECRET es la clave con la que se firman los tokens de sesión (y las
    claves de las compras online, ver compras/utils/clave-orden.ts). Quien la
    conoce puede fabricarse un token de cualquier usuario, incluido el
    administrador, sin saber su contraseña.

    Antes, si faltaba, se usaba 'dev-secret': un texto escrito en el código
    (que está en GitHub), así que cualquiera podía fabricar tokens válidos y
    nadie se enteraba. Ahora, si falta o es demasiado corta, el backend NO
    ARRANCA: tira el error al iniciar y se cierra, antes de atender ningún
    pedido. Es preferible que se note al publicar a que funcione abierto.
*/
const LARGO_MINIMO_SECRETO = 32;

export const jwtSecret = (): string => {
    const secreto = process.env.JWT_SECRET?.trim();
    if (!secreto) {
        throw new Error('Falta JWT_SECRET en el .env: el backend no arranca sin la clave para firmar las sesiones');
    }
    if (secreto.length < LARGO_MINIMO_SECRETO) {
        throw new Error(
            `JWT_SECRET es demasiado corta (${secreto.length} caracteres): tiene que tener al menos ${LARGO_MINIMO_SECRETO}. Generá una al azar con: node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`,
        );
    }
    return secreto;
};

/*
    Dirección del frontend (FRONTEND_URL del .env), sin "/" al final. Se usa
    para tres cosas: CORS (el backend solo acepta pedidos de esa página), el
    link "ver mi compra" del mail de las entradas y la vuelta desde Mercado
    Pago. En la PC es http://localhost:5173; al publicar, se cambia en el .env.
*/
export const frontendUrl = () => (process.env.FRONTEND_URL?.trim() || 'http://localhost:5173').replace(/\/+$/, '');

/*
    Cuántos servidores intermedios (proxies) hay delante del backend
    (TRUST_PROXY del .env). Sirve para que la auditoría guarde la IP real de
    cada usuario: con un intermediario (Nginx, Render...), las conexiones
    llegan desde él y la IP del usuario viene en la cabecera X-Forwarded-For.

    Vacío o 0 (en la PC, o publicado sin intermediario): se usa la IP de la
    conexión y la cabecera se ignora. No se debe poner si no hay intermediario:
    cualquiera podría mandar esa cabecera y registrar una IP inventada.
*/
export const proxiesDeConfianza = (): number => {
    const valor = process.env.TRUST_PROXY?.trim();
    if (!valor) return 0;
    const cantidad = Number(valor);
    if (!Number.isInteger(cantidad) || cantidad < 0) {
        throw new Error(`TRUST_PROXY tiene que ser la cantidad de servidores intermedios (por ejemplo 1), no "${valor}"`);
    }
    return cantidad;
};

/*
    Cuántas conexiones a la base puede usar el backend a la vez (DB_CONEXIONES
    del .env). Si no está, 30. El valor depende del hosting: tiene que quedar
    bastante por debajo del máximo que admite la base ("SHOW max_connections"),
    contando cada copia del backend que esté andando y las herramientas que
    también se conecten. Si es demasiado alto, la base rechaza conexiones.
*/
const CONEXIONES_POR_DEFECTO = 30;

export const conexionesDeBase = (): number => {
    const valor = process.env.DB_CONEXIONES?.trim();
    if (!valor) return CONEXIONES_POR_DEFECTO;
    const cantidad = Number(valor);
    if (!Number.isInteger(cantidad) || cantidad < 1) {
        throw new Error(`DB_CONEXIONES tiene que ser un número entero de 1 o más (por ejemplo 20), no "${valor}"`);
    }
    return cantidad;
};

// Cuánto dura una sesión (JWT_EXPIRES_IN del .env, por ejemplo "8h" o "30m"). Si no está, 8 horas
export const jwtDuracion = () => (process.env.JWT_EXPIRES_IN?.trim() || '8h') as JwtSignOptions['expiresIn'];
