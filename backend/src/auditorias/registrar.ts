import { Logger } from '@nestjs/common';
import { Prisma, TablaSistema } from '@prisma/client';
import { contextoSolicitud } from '../utils/contexto-solicitud';
import type { CodigoAccion } from './acciones';

type Db = Prisma.TransactionClient;

export type DatosAuditoria = {
    codigo: CodigoAccion;
    // null: una edición que no cambió nada (ver detalleEdicion). No se registra
    descripcion: string | null;
    tabla?: TablaSistema;
    idRegistro?: number;
    exito?: boolean;
    // Por defecto, el usuario de la solicitud (lo deja el AuthGuard). El login lo indica a mano
    idUsuario?: number | null;
    usuarioIngresado?: string;
};

const logger = new Logger('Auditoria');

/*
    Deja asentada una acción en la auditoría.

    Se llama con el cliente de la transacción (tx) del cambio que se
    registra: si el cambio se guarda, su registro también; si algo falla,
    no queda ninguno de los dos. Nunca hay un cambio sin registro ni un
    registro de algo que no pasó.

    Quién y desde dónde salen del contexto de la solicitud (ver
    utils/contexto-solicitud.ts), así los servicios no tienen que recibir
    el usuario solo para esto.
*/
export const registrarAuditoria = async (db: Db, datos: DatosAuditoria) => {
    if (datos.descripcion === null) return null;
    const contexto = contextoSolicitud();
    const idUsuario = datos.idUsuario !== undefined ? datos.idUsuario : (contexto?.idUsuario ?? null);
    if (idUsuario === null && datos.codigo !== 'sesion.ingresoFallido') {
        // No debería pasar: toda acción (salvo un login fallido) la hace alguien logueado
        logger.warn(`Registro de auditoría sin usuario: ${datos.codigo}`);
    }
    return db.auditoria.create({
        data: {
            codigo: datos.codigo,
            descripcion: datos.descripcion,
            tabla: datos.tabla,
            idRegistro: datos.idRegistro,
            exito: datos.exito ?? true,
            idUsuario,
            usuarioIngresado: datos.usuarioIngresado,
            ip: contexto?.ip,
        },
    });
};

/*
    Para armar el detalle de una edición: compara los campos que vinieron en
    el pedido con los que había y devuelve solo los que cambiaron, ya
    escritos para el usuario: «Nombre: "Kiosco" → "Kiosco Centro"».

    campos: { campoEnLaBase: 'Etiqueta' } o { campo: ['Etiqueta', formato] }.
*/
type Formato = (valor: unknown) => string;
type Campos = Record<string, string | readonly [string, Formato]>;

// Un valor de la base como texto: Decimal y los demás objetos con su propio toString ("1500.5", no "[object Object]")
const comoTexto = (valor: unknown): string =>
    typeof valor === 'object' && valor !== null ? (valor as { toString(): string }).toString() : String(valor);

export const texto: Formato = (valor) =>
    valor === null || valor === undefined || valor === '' ? '(vacío)' : `"${comoTexto(valor)}"`;

// $1.500 o $2.000,50 (con centavos solo si los tiene)
export const plata: Formato = (valor) => {
    if (valor === null || valor === undefined) return '(vacío)';
    const numero = Number(valor);
    const decimales = Number.isInteger(numero) ? 0 : 2;
    return `$${numero.toLocaleString('es-AR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })}`;
};

const ZONA = 'America/Argentina/Buenos_Aires';

// Un día guardado sin hora (se guarda a las 00:00 UTC: se muestra en UTC para no correrlo)
export const dia: Formato = (valor) =>
    valor ? new Date(valor as string).toLocaleDateString('es-AR', { timeZone: 'UTC' }) : '(vacío)';

// "02/01/2027 23:06", en hora argentina
export const fechaHora: Formato = (valor) =>
    valor
        ? new Date(valor as string)
            .toLocaleString('es-AR', {
                timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
            })
            .replace(',', '')
        : '(vacío)';

export const simple: Formato = (valor) => (valor === null || valor === undefined ? '(vacío)' : comoTexto(valor));

// Un campo vacío es lo mismo guardado como null o como "": pasar de uno a otro no es un cambio
const comparable = (valor: unknown) => {
    if (valor === '') return null;
    if (valor instanceof Date) return valor.getTime();
    return valor !== null && typeof valor === 'object' ? (valor as { toString(): string }).toString() : valor;
};

export const describirCambios = (antes: object, nuevos: object, campos: Campos): string[] => {
    const a = antes as Record<string, unknown>;
    const n = nuevos as Record<string, unknown>;
    const cambios: string[] = [];
    for (const [campo, definicion] of Object.entries(campos)) {
        if (n[campo] === undefined) continue; // no vino en el pedido: no se tocó
        const [etiqueta, formato] = typeof definicion === 'string' ? [definicion, texto] : definicion;
        // Decimal de Prisma y número se comparan por su valor
        const valorAntes = comparable(a[campo]);
        const valorNuevo = comparable(n[campo]);
        const iguales =
            typeof valorAntes === 'string' && typeof valorNuevo === 'number'
                ? Number(valorAntes) === valorNuevo
                : valorAntes === valorNuevo;
        if (!iguales) cambios.push(`${etiqueta}: ${formato(a[campo])} → ${formato(n[campo])}`);
    }
    return cambios;
};

// «la jornada "Sábado" del 21/11/26 20:00 del evento "Fiesta"» (los ids no le dicen nada a quien lee la auditoría)
export const describirJornada = async (db: Db, idJornada: number) => {
    const j = await db.jornada.findUnique({ where: { id: idJornada }, include: { evento: { select: { nombre: true } } } });
    if (!j) return `la jornada ${idJornada}`;
    return `la jornada ${j.nombre ? `"${j.nombre}" ` : ''}del ${fechaHora(j.fechaHoraInicio)} del evento "${j.evento.nombre}"`;
};

// «el lote "General" (online) de la jornada ...»
export const describirLote = async (db: Db, lote: { descripcion: string; esFisica: boolean; idJornada: number }) =>
    `el lote "${lote.descripcion}" (${lote.esFisica ? 'físico' : 'online'}) de ${await describirJornada(db, lote.idJornada)}`;

// Para listas (rubros de un proveedor, permisos de un perfil): «Rubros: agregó "A"; quitó "B"», o null si no cambió
export const cambioDeLista = (etiqueta: string, antes: string[], despues: string[]): string | null => {
    const agregados = despues.filter((x) => !antes.includes(x));
    const quitados = antes.filter((x) => !despues.includes(x));
    if (agregados.length === 0 && quitados.length === 0) return null;
    const partes: string[] = [];
    if (agregados.length > 0) partes.push(`agregó ${agregados.map((x) => `"${x}"`).join(', ')}`);
    if (quitados.length > 0) partes.push(`quitó ${quitados.map((x) => `"${x}"`).join(', ')}`);
    return `${etiqueta}: ${partes.join('; ')}`;
};

// "Editó X. cambio 1; cambio 2", o null si se guardó lo mismo que había: eso no se registra
export const detalleEdicion = (que: string, cambios: string[]) =>
    cambios.length > 0 ? `Editó ${que}. ${cambios.join('; ')}` : null;
