import { formatPrecio } from "../../../utils/formatoPrecio";

// Los mismos textos en la pantalla del evento y en el panel de pendientes
export const textoSolicitudes = (cantidad: number, monto: string) =>
    `${cantidad === 1 ? "1 devolución pendiente" : `${cantidad} devoluciones pendientes`} de resolver (${formatPrecio(Number(monto))})`;

export const textoPagos = (cantidad: number) =>
    cantidad === 1 ? "1 pago sin entradas para devolver" : `${cantidad} pagos sin entradas para devolver`;
