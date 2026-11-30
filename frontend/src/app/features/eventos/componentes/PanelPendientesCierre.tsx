import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarCheck, CircleCheck } from "lucide-react";
import { RUTAS } from "../../../constantes/Rutas";
import type { EventoPendienteDeCierre } from "../../../services/eventosService";
import type { DevolucionesPendientes } from "../../../services/reembolsosService";
import type { PagosADevolver } from "../../../services/ventasService";
import { textoPagos, textoSolicitudes } from "../utils/textosDevoluciones";

type PanelPendientesCierreProps = {
    eventos: EventoPendienteDeCierre[];
    // Lo que falta devolver, de eventos en cualquier estado (vacío sin el permiso para verlo)
    devoluciones: DevolucionesPendientes["eventos"];
    pagos: PagosADevolver[];
};

/*
    Eventos con algo pendiente: los que ya concluyeron todas sus jornadas y
    solo falta cerrar (con lo que frena el cierre de cada uno) y los que
    tienen plata para devolver, estén como estén. Los criterios de cierre son
    los mismos que usa el botón Finalizar (los calcula el backend), así el
    panel y el botón nunca dicen cosas distintas. Las devoluciones se avisan
    en rojo y no frenan el cierre.

    En pantallas grandes el panel va al lado de los cards y toma su alto (absolute
    dentro de un contenedor relative): así los cards marcan la altura de la fila y
    la lista scrollea adentro, en vez de estirarlos.
*/
const PanelPendientesCierre = ({ eventos, devoluciones, pagos }: PanelPendientesCierreProps) => {
    // Un renglón por evento
    const nombres = new Map([...eventos, ...devoluciones, ...pagos].map((e) => [e.id, e.nombre]));
    const filas = [...nombres].map(([id, nombre]) => ({
        id,
        nombre,
        cierre: eventos.find((e) => e.id === id),
        devolucion: devoluciones.find((e) => e.id === id),
        pago: pagos.find((e) => e.id === id),
    }));
    // Primero los que deben plata, para que no queden al fondo de la lista; el resto, del cierre más viejo al más nuevo
    const debe = (fila: (typeof filas)[number]) => Number(Boolean(fila.devolucion || fila.pago));
    filas.sort((a, b) => debe(b) - debe(a));

    return (
    <div className="xl:relative">
        <section
            aria-label="Eventos con pendientes"
            className="flex flex-col rounded-xl border border-gray-100 bg-white shadow-sm xl:absolute xl:inset-0"
        >
            <header className="flex shrink-0 items-center gap-4 border-b border-gray-100 p-5">
                <div className="flex items-center justify-center rounded-xl bg-purple-50 p-3 text-purple-500">
                    <CalendarCheck />
                </div>
                <div className="flex flex-col">
                    <span className="text-2xl font-bold leading-none text-gray-900 tabular-nums">{filas.length}</span>
                    <span className="mt-1 text-sm text-gray-500">Eventos con pendientes</span>
                </div>
            </header>

            {filas.length === 0 ? (
                <p className="flex flex-1 items-center justify-center gap-2 p-6 text-sm text-gray-400">
                    <CircleCheck className="h-4 w-4 text-emerald-500" />
                    Todo al día
                </p>
            ) : (
                // Si hay muchos eventos, la lista scrollea (en pantallas chicas con un alto máximo)
                <ul className="flex max-h-72 min-h-0 flex-1 flex-col divide-y divide-gray-100 overflow-y-auto xl:max-h-none">
                    {filas.map(({ id, nombre, cierre, devolucion, pago }) => {
                        const listo = cierre && cierre.jornadasSinFinalizar.length === 0 && cierre.ticketsSinRendir.length === 0;
                        return (
                            <li key={id} className="flex flex-col gap-1.5 px-5 py-3">
                                <div className="flex items-center justify-between gap-3">
                                    <span className="truncate text-sm font-semibold text-gray-800">{nombre}</span>
                                    <Link
                                        to={RUTAS.eventos.detalle(id)}
                                        className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                                    >
                                        Ir <ArrowRight className="h-3.5 w-3.5" />
                                    </Link>
                                </div>
                                <ul className="flex flex-col gap-1 text-xs text-gray-600">
                                    {devolucion && (
                                        <Pendiente color="bg-red-600" className="font-medium text-red-700">
                                            {textoSolicitudes(devolucion.solicitudes, devolucion.monto)}
                                        </Pendiente>
                                    )}
                                    {pago && (
                                        <Pendiente color="bg-red-600" className="font-medium text-red-700">
                                            {textoPagos(pago.pagos)}
                                        </Pendiente>
                                    )}
                                    {cierre && cierre.jornadasSinFinalizar.length > 0 && (
                                        <Pendiente color="bg-amber-500">
                                            Finalizar {cierre.jornadasSinFinalizar.map((j) => j.nombre).join(", ")}
                                        </Pendiente>
                                    )}
                                    {cierre && cierre.ticketsSinRendir.length > 0 && (
                                        <Pendiente color="bg-amber-500">
                                            Rendir: {cierre.ticketsSinRendir.map((t) => `${t.puntoVenta.nombre} (${t.cantidad})`).join(", ")}
                                        </Pendiente>
                                    )}
                                    {cierre && cierre.jornadasBorrador > 0 && (
                                        <Pendiente color="bg-gray-300">
                                            {cierre.jornadasBorrador === 1
                                                ? "1 jornada en borrador se descarta al finalizar"
                                                : `${cierre.jornadasBorrador} jornadas en borrador se descartan al finalizar`}
                                        </Pendiente>
                                    )}
                                    {listo && (
                                        <li className="flex items-center gap-1.5 font-medium text-emerald-700">
                                            <CircleCheck className="h-3.5 w-3.5" />
                                            Listo para finalizar
                                        </li>
                                    )}
                                </ul>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    </div>
    );
};

// Un renglón de la lista: rojo es plata para devolver, ámbar lo que frena el cierre y gris solo un aviso
const Pendiente = ({ color, className = "", children }: { color: string; className?: string; children: ReactNode }) => (
    <li className={`flex items-start gap-2 ${className}`}>
        <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${color}`} />
        <span>{children}</span>
    </li>
);

export default PanelPendientesCierre;
