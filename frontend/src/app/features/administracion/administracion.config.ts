import { ZONA_ARGENTINA } from "../../utils/zonaHoraria";

/*
    Quién entra a las pantallas de gastos, ingresos y productos de un evento.
    Hay dos niveles, y salen de los permisos de siempre (no hay uno aparte):
    - Registrar rápido, desde el inicio de Administración: "crear".
    - "Administrar Evento", para revisar y corregir lo cargado y armar la lista
      de productos: hay que poder VER algo de lo que está adentro.
    Los usan las rutas, el menú y las tarjetas del inicio, para que coincidan.
    No hace falta "eventos.ver": estos permisos ya incluyen consultar los
    eventos (ver utils/lecturas.ts).
*/

// Con al menos uno se puede abrir la pantalla de un evento ("Administrar Evento")
export const PERMISOS_ADMINISTRAR_EVENTO = ["gastos.ver", "ingresos.ver", "productos.ver"];

/*
    Plazos desde la última jornada de un evento:
    - Hasta 1 mes: se puede cargar rápido, desde el inicio de Administración.
      Después es fácil que sea un error (cargar en un evento viejo) y se hace
      entrando a "Administrar Evento". Es solo una ayuda de la pantalla.
    - Hasta 3 meses: se agrega, modifica y elimina desde "Administrar Evento".
      Después las cuentas quedan cerradas y solo el Administrador puede (esto
      lo controla el servidor, ver movimiento-financiero.service).
*/
const MESES_DE_CARGA_RAPIDA = 1;
const MESES_DE_CORRECCION = 3;

const diaArgentino = (momento: Date) => momento.toLocaleDateString("en-CA", { timeZone: ZONA_ARGENTINA });

// El día en que se cumple el plazo todavía cuenta como dentro
const pasaronMeses = (finDelEvento: string, meses: number) => {
    const [anio, mes, dia] = diaArgentino(new Date(finDelEvento)).split("-").map(Number);
    // Si el día no existe en el mes de destino se toma el último: 31/01 más un mes es 28/02, no 03/03
    const ultimoDelMes = new Date(Date.UTC(anio, mes + meses, 0)).getUTCDate();
    const limite = new Date(Date.UTC(anio, mes - 1 + meses, Math.min(dia, ultimoDelMes))).toISOString().slice(0, 10);
    return diaArgentino(new Date()) > limite;
};

export const cargaRapidaVencida = (finDelEvento: string) => pasaronMeses(finDelEvento, MESES_DE_CARGA_RAPIDA);

export const cuentasCerradas = (finDelEvento: string) => pasaronMeses(finDelEvento, MESES_DE_CORRECCION);

// Los que tienen que ver con la plata del evento
export const PERMISOS_DE_MOVIMIENTOS = ["gastos.ver", "ingresos.ver", "gastos.crear", "ingresos.crear"];

// Con al menos uno se entra al inicio de Administración: a registrar o a administrar
export const PERMISOS_DEL_INICIO = [...PERMISOS_DE_MOVIMIENTOS, "productos.ver"];
