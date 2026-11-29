import { useState } from "react";
import { ChevronDown } from "lucide-react";
import Btn from "../../../ui/componentes/Btn";
import ConfirmarAccion from "../../../ui/componentes/ConfirmarAccion";
import { cn } from "../../../../lib/cn";
import { formatPrecio } from "../../../utils/formatoPrecio";
import { horaArgentina } from "../../../utils/zonaHoraria";
import type { VentaBuffet, VentasDeJornada } from "../../../services/buffetService";

type VentasDeLaJornadaProps = {
    datos: VentasDeJornada | null;
    // Por qué falló el último pedido de la lista ("" si salió bien)
    error: string;
    onReintentar: () => void;
    onAnular: (venta: VentaBuffet) => Promise<void>;
};

/*
    Las ventas del buffet de la jornada, en una barra que ocupa poco: cerrada
    muestra cuántas ventas hay y el total (un control rápido de la caja).
    Abierta lista cada venta; tocándola se ven sus productos, y desde ahí se
    anula si fue un error. Las anuladas quedan a la vista, tachadas, y no
    suman al total. Cada vendedor ve las suyas (el administrador, todas): eso
    lo decide el backend.
*/
const VentasDeLaJornada = ({ datos, error, onReintentar, onAnular }: VentasDeLaJornadaProps) => {
    const [abierta, setAbierta] = useState(false);
    const [detalleAbierto, setDetalleAbierto] = useState<number | null>(null);
    const [aAnular, setAAnular] = useState<VentaBuffet | null>(null);

    const ventas = datos?.ventas ?? [];
    const titulo = datos?.soloPropias ? "Mis ventas de la jornada" : "Ventas de la jornada";

    return (
        <section aria-label={titulo} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <button
                type="button"
                onClick={() => setAbierta((a) => !a)}
                aria-expanded={abierta}
                className="flex w-full cursor-pointer items-center justify-between gap-4 px-3 py-4 text-left sm:px-6"
            >
                <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-semibold text-slate-900">{titulo}</span>
                    <span className="text-sm text-slate-500">
                        {datos ? `${datos.cantidad} ${datos.cantidad === 1 ? "venta" : "ventas"}` : error ? "Sin datos" : "Cargando…"}
                    </span>
                </span>
                <span className="flex items-center gap-3">
                    {datos && <span className="text-lg font-bold tabular-nums text-slate-900">{formatPrecio(Number(datos.total))}</span>}
                    <ChevronDown className={cn("h-5 w-5 text-slate-400 transition-transform", abierta && "rotate-180")} />
                </span>
            </button>

            {/* A la vista aunque la barra esté cerrada: el total de arriba puede no servir para cerrar la caja */}
            {error && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-amber-200 bg-amber-50 px-3 py-3 sm:px-6">
                    <p role="alert" className="text-sm text-amber-900">
                        {datos
                            ? "No se pudieron actualizar las ventas: el total puede estar desactualizado."
                            : "No se pudieron cargar las ventas."}{" "}
                        {error}
                    </p>
                    <Btn variant="outline" size="sm" onClick={onReintentar}>
                        Reintentar
                    </Btn>
                </div>
            )}

            {abierta && datos && (
                <div className="border-t border-slate-100">
                    {/* Lo que tendría que haber en la caja, por medio de pago */}
                    <div className="flex flex-wrap gap-x-6 gap-y-1 bg-slate-50 px-3 py-3 sm:px-6 text-sm text-slate-600">
                        {datos.porMedioPago.map((m) => (
                            <span key={m.medioPago}>
                                {m.medioPago}: <strong className="text-slate-900">{formatPrecio(Number(m.total))}</strong>
                            </span>
                        ))}
                    </div>

                    {ventas.length === 0 ? (
                        <p className="px-3 py-6 sm:px-6 text-sm text-slate-400">
                            {datos.soloPropias ? "Todavía no registraste ventas en esta jornada." : "Todavía no hay ventas en esta jornada."}
                        </p>
                    ) : (
                        <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                            {ventas.map((venta) => {
                                const anulada = venta.estado === "Anulada";
                                const verDetalle = detalleAbierto === venta.id;
                                return (
                                    <li key={venta.id}>
                                        <div className="flex flex-col gap-2 px-3 py-3 sm:px-6 md:flex-row md:items-center md:gap-3">
                                            <button
                                                type="button"
                                                onClick={() => setDetalleAbierto(verDetalle ? null : venta.id)}
                                                aria-expanded={verDetalle}
                                                className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-left text-sm md:grid md:flex-1 md:grid-cols-[4rem_3.5rem_1fr_5rem_7rem] md:gap-3"
                                            >
                                                <span className="font-semibold text-slate-800">N° {venta.id}</span>
                                                <span className="text-slate-500">{horaArgentina(venta.fechaHora)}</span>
                                                <span className="truncate text-slate-600">{venta.usuario.nombre}</span>
                                                <span className="text-slate-600">{venta.medioPago}</span>
                                                <span className={cn("ml-auto text-right font-semibold tabular-nums md:ml-0", anulada ? "text-slate-400 line-through" : "text-slate-900")}>
                                                    {formatPrecio(Number(venta.total))}
                                                </span>
                                            </button>
                                            <div className="text-right md:w-24 md:shrink-0">
                                                {anulada ? (
                                                    <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">Anulada</span>
                                                ) : (
                                                    <Btn variant="outline" size="sm" onClick={() => setAAnular(venta)}>
                                                        Anular
                                                    </Btn>
                                                )}
                                            </div>
                                        </div>

                                        {verDetalle && (
                                            <div className="mx-3 sm:mx-6 mb-3 flex flex-col gap-1 rounded-xl bg-slate-50 px-4 py-3 text-sm">
                                                {venta.detalleVenta.map((d) => (
                                                    <div key={d.producto.id} className="flex justify-between gap-3 text-slate-600">
                                                        <span>{d.cantidad} × {d.producto.nombre}</span>
                                                        <span className="tabular-nums">{formatPrecio(Number(d.subtotal))}</span>
                                                    </div>
                                                ))}
                                                {anulada && venta.fechaAnulacion && (
                                                    <p className="mt-1 text-xs text-red-700">
                                                        Anulada a las {horaArgentina(venta.fechaAnulacion)}
                                                        {venta.usuarioAnulacion ? ` por ${venta.usuarioAnulacion.nombre}` : ""}
                                                    </p>
                                                )}
                                            </div>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            )}

            <ConfirmarAccion
                isOpen={aAnular !== null}
                title="Anular venta"
                mensaje={aAnular ? `Anular la venta N° ${aAnular.id} de ${formatPrecio(Number(aAnular.total))} (deja de contar en la caja y en los informes; no se puede deshacer)` : ""}
                onConfirmar={async () => {
                    if (!aAnular) return;
                    await onAnular(aAnular);
                    setAAnular(null);
                }}
                onCancelar={() => setAAnular(null)}
            />
        </section>
    );
};

export default VentasDeLaJornada;
