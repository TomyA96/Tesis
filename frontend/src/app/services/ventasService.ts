import { api } from "./api";
import type { EstadoOrden } from "./comprasService";

/*
    Consulta de las ventas de un evento (solo lectura, permiso ventas.ver) y
    el reenvío de las entradas de una orden online (permiso compras.reenviar).
    Los montos llegan como texto porque en la base son Decimal: convertirlos
    con Number() antes de formatearlos.
*/

// Asignado no está: un ticket en un local cuenta como venta recién cuando se rinde (o si se usó en la puerta)
export const ESTADOS_VENDIDOS = ["Vendido", "Usado", "Reembolsado"] as const;
export type EstadoVendido = (typeof ESTADOS_VENDIDOS)[number];

export const CANALES = ["Online", "Puerta", "Local"] as const;
export type Canal = (typeof CANALES)[number];
export const nombreCanal: Record<Canal, string> = {
    Online: "Online",
    Puerta: "Boletería",
    Local: "Punto de venta",
};

export interface OpcionesVentas {
    evento: { id: number; nombre: string };
    jornadas: { id: number; nombre: string | null; fechaHoraInicio: string }[];
    lotes: { id: number; idJornada: number; descripcion: string; esFisica: boolean }[];
}

export interface TicketVendido {
    id: number;
    numero: string;
    precio: string;
    estado: EstadoVendido;
    canal: Canal;
    // Null en un ticket de local que se usó antes de que el local lo rindiera
    fechaVenta: string | null;
    lote: { id: number; descripcion: string };
    jornada: { id: number; nombre: string | null; fechaHoraInicio: string };
    idOrden: number | null;
    comprador: { nombre: string; dni: string; email: string } | null;
    puntoVenta: string | null;
    vendedor: string | null;
    sinRendir: boolean;
    fechaIngreso: string | null;
}

export interface OrdenOnline {
    id: number;
    fechaHora: string;
    estado: EstadoOrden;
    total: string;
    // Null = el mail con las entradas nunca salió
    emailEnviadoEn: string | null;
    cliente: { nombre: string; dni: string; email: string; telefono: string | null } | null;
    cantidad: number;
    detalles: {
        cantidad: number;
        subtotal: string;
        entrada: { descripcion: string; jornada: { nombre: string | null; fechaHoraInicio: string } };
    }[];
}

export interface Pagina<T> {
    items: T[];
    total: number;
    pagina: number;
    porPagina: number;
}

export interface FiltrosTickets {
    idJornada?: number;
    idEntrada?: number;
    estado?: EstadoVendido;
    canal?: Canal;
    buscar?: string;
    pagina?: number;
}

export interface FiltrosOrdenes {
    estado?: EstadoOrden;
    mail?: "si" | "no";
    buscar?: string;
    pagina?: number;
}

// Solo los filtros con valor: "?idEvento=5&estado=Usado"
const query = (filtros: Record<string, string | number | undefined>) =>
    new URLSearchParams(
        Object.entries(filtros)
            .filter((par): par is [string, string | number] => par[1] !== undefined && par[1] !== "")
            .map(([clave, valor]) => [clave, String(valor)]),
    ).toString();

export function getOpcionesVentas(idEvento: number) {
    return api.get<OpcionesVentas>(`/ventas/opciones?idEvento=${idEvento}`);
}

export function getTicketsVendidos(idEvento: number, filtros: FiltrosTickets) {
    return api.get<Pagina<TicketVendido> & { monto: string }>(`/ventas/tickets?${query({ idEvento, ...filtros })}`);
}

export function getOrdenesOnline(idEvento: number, filtros: FiltrosOrdenes) {
    return api.get<Pagina<OrdenOnline>>(`/ventas/ordenes?${query({ idEvento, ...filtros })}`);
}

// Sin email se mandan al que ya tiene el cliente; con email, se corrige el del cliente y se mandan ahí
export function reenviarEntradas(idOrden: number, email?: string) {
    return api.post<{ idOrden: number; email: string; emailCorregido: boolean }>(
        `/compras/${idOrden}/reenviar-entradas`,
        email ? { email } : {},
    );
}
