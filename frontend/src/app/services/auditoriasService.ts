import { api } from "./api";
import type { Pagina } from "./ventasService";

/*
    Consulta de la auditoría (permiso auditorias.ver). Los registros los crea
    el backend al hacer cada acción: desde acá solo se leen.
*/

export const MODULOS = ["Seguridad", "Eventos", "Entradas", "Finanzas", "Catálogos"] as const;
export type Modulo = (typeof MODULOS)[number];

export interface UsuarioAuditoria {
    id: number;
    usuario: string;
    nombre: string;
    eliminado: boolean;
}

export interface RegistroAuditoria {
    id: number;
    fecha: string;
    codigo: string;
    // Nombre legible de la acción ("Editar gasto") y su módulo
    accion: string;
    modulo: Modulo | null;
    exito: boolean;
    descripcion: string;
    // Null solo en un login fallido con un usuario que no existe
    usuario: UsuarioAuditoria | null;
    // En los logins: el nombre de usuario que se escribió
    usuarioIngresado: string | null;
    tabla: string | null;
    idRegistro: number | null;
    ip: string | null;
}

export interface OpcionesAuditoria {
    usuarios: UsuarioAuditoria[];
    modulos: Modulo[];
    acciones: { codigo: string; nombre: string; modulo: Modulo }[];
}

export interface FiltrosAuditoria {
    idUsuario?: number;
    modulo?: Modulo;
    exito?: "si" | "no";
    desde?: string; // "AAAA-MM-DD"
    hasta?: string;
    buscar?: string;
    pagina?: number;
}

export interface ResumenSeguridad {
    tarjetas: {
        usuarios: number;
        usuariosActivos: number;
        perfiles: number;
        alertas24h: number;
        loginsFallidos: number;
        accesosDenegados: number;
    };
    actividad: {
        id: number;
        usuario: string;
        nombre: string;
        estado: "Activo" | "Inactivo" | "Bloqueado";
        ultimoAcceso: string | null;
        acciones7dias: number;
    }[];
    alertas: RegistroAuditoria[];
}

// Solo los filtros con valor: "?modulo=Seguridad&exito=no"
const query = (filtros: FiltrosAuditoria) =>
    new URLSearchParams(
        Object.entries(filtros)
            .filter((par): par is [string, string | number] => par[1] !== undefined && par[1] !== "")
            .map(([clave, valor]) => [clave, String(valor)]),
    ).toString();

export function getAuditorias(filtros: FiltrosAuditoria) {
    return api.get<Pagina<RegistroAuditoria>>(`/auditorias?${query(filtros)}`);
}

export function getOpcionesAuditoria() {
    return api.get<OpcionesAuditoria>("/auditorias/opciones");
}

export function getResumenSeguridad() {
    return api.get<ResumenSeguridad>("/auditorias/resumen");
}

// Quién hizo la acción, para mostrar: "admin", o el usuario que se intentó en un login fallido
export const quienLoHizo = (r: RegistroAuditoria) =>
    r.usuario ? r.usuario.usuario : r.usuarioIngresado ? `${r.usuarioIngresado} (no existe)` : "—";
