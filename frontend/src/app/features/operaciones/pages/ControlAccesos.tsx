import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { CircleAlert, CircleCheck, CircleX, LoaderCircle, ScanLine, WifiOff } from "lucide-react";
import ContenedorDatos from "../../../ui/componentes/ContenedorDatos";
import LectorQr from "../componentes/LectorQr";
import { cn } from "../../../../lib/cn";
import { horaArgentina } from "../../../utils/zonaHoraria";
import { SIN_CONEXION } from "../../../services/api";
import {
    getAccesos,
    getResumenAccesos,
    registrarAcceso,
    type Acceso,
    type ResumenAccesos,
} from "../../../services/accesosService";
import { useAuth } from "../../../context/AuthContext";
import SiPuede from "../../../ui/navegacion/SiPuede";

// Cuánto queda a la vista el resultado de una lectura antes de limpiarse para la siguiente
const SEGUNDOS_RESULTADO = 4;
// Cada cuánto se actualizan el contador y los últimos ingresos (mismo ritmo que la boletería)
const REFRESCO_MS = 15_000;
// El mismo ticket no se vuelve a verificar hasta que deje de verse este tiempo
const OLVIDO_MS = 2_000;
// Después de un resultado no se lee otro ticket por un instante: el portero tiene que llegar a verlo
const PAUSA_MS = 1_500;
// Sin conexión se espera un poco más antes de volver a intentar con el ticket que siga a la vista
const REINTENTO_MS = 3_000;

type Resultado = {
    tipo: "pasa" | "advertencia" | "rechazo" | "sinVerificar";
    titulo: string;
    detalle: string;
};

const estilos: Record<Resultado["tipo"], { caja: string; icono: React.ReactNode }> = {
    pasa: { caja: "border-emerald-200 bg-emerald-50 text-emerald-900", icono: <CircleCheck className="h-10 w-10 shrink-0 text-emerald-600" /> },
    advertencia: { caja: "border-amber-200 bg-amber-50 text-amber-900", icono: <CircleAlert className="h-10 w-10 shrink-0 text-amber-500" /> },
    rechazo: { caja: "border-red-200 bg-red-50 text-red-900", icono: <CircleX className="h-10 w-10 shrink-0 text-red-600" /> },
    sinVerificar: { caja: "border-orange-300 bg-orange-50 text-orange-900", icono: <WifiOff className="h-10 w-10 shrink-0 text-orange-500" /> },
};

/*
    La pantalla de la puerta: la cámara lee el QR y el ingreso se registra
    solo, sin tocar nada.

    El resultado se muestra grande y por color, para leerlo de un vistazo:
    verde pasa, amarillo pasa pero sin venta registrada, rojo no pasa (con el
    motivo que da el backend), naranja no se pudo verificar (sin conexión).

    La cámara entrega el mismo código muchas veces por segundo, así que:
    - un ticket que sigue a la vista se verifica una sola vez;
    - mientras se verifica uno (y un instante después) no se toma otro; si
      apareció y se fue sin verificarse, se avisa.
*/
const ControlAccesos = () => {
    const { idJornada } = useParams();
    const id = Number(idJornada);

    const [verificando, setVerificando] = useState(false);
    const [resultado, setResultado] = useState<Resultado | null>(null);
    const [otroSinVerificar, setOtroSinVerificar] = useState(false);
    const [resumen, setResumen] = useState<ResumenAccesos | null>(null);
    const [ultimos, setUltimos] = useState<Acceso[]>([]);
    const [error, setError] = useState("");
    // En refs y no en estado: la cámara puede leer de nuevo antes de que la pantalla se vuelva a dibujar
    const ocupado = useRef(false);
    const libreDesde = useRef(0);
    const ultimaLectura = useRef({ codigo: "", vistoEn: 0 });
    // El conteo y la lista de ingresos piden accesos.ver; escanear, solo accesos.registrar
    const { puede } = useAuth();
    const veAccesos = puede("accesos.ver");

    const recargar = useCallback(async () => {
        if (!veAccesos) return;
        try {
            const [nuevoResumen, nuevosAccesos] = await Promise.all([getResumenAccesos(id), getAccesos(id)]);
            setResumen(nuevoResumen);
            setUltimos(nuevosAccesos);
            setError("");
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudieron cargar los ingresos");
        }
    }, [id, veAccesos]);

    /*
        Además de recargar después de cada lectura, se refresca solo cada
        tantos segundos: si hay otra puerta (u otro dispositivo) registrando
        ingresos, el contador y la lista muestran los de todas.
    */
    useEffect(() => {
        recargar();
        const intervalo = window.setInterval(recargar, REFRESCO_MS);
        return () => window.clearInterval(intervalo);
    }, [recargar]);

    // El resultado se limpia solo; si llega otra lectura antes, el temporizador vuelve a empezar
    useEffect(() => {
        if (!resultado) return;
        const temporizador = window.setTimeout(() => setResultado(null), SEGUNDOS_RESULTADO * 1000);
        return () => window.clearTimeout(temporizador);
    }, [resultado]);

    const verificar = async (codigo: string) => {
        ocupado.current = true;
        setVerificando(true);
        setOtroSinVerificar(false);
        setResultado(null); // el resultado anterior no puede confundirse con el de este ticket
        let pausa = PAUSA_MS;
        try {
            const ingreso = await registrarAcceso(id, codigo);
            const detalle = `${ingreso.ticket.entrada} · N° ${ingreso.ticket.numero}`;
            setResultado(
                ingreso.advertencia
                    ? { tipo: "advertencia", titulo: "Puede pasar", detalle: `${detalle} — ${ingreso.advertencia}` }
                    : { tipo: "pasa", titulo: "Puede pasar", detalle },
            );
            recargar();
        } catch (err) {
            const detalle = err instanceof Error ? err.message : "No se pudo registrar el ingreso";
            if (detalle === SIN_CONEXION) {
                // No es un rechazo: si sigue a la vista se vuelve a intentar (no cuenta como "otro ticket")
                ultimaLectura.current = { codigo, vistoEn: 0 };
                pausa = REINTENTO_MS;
                setResultado({ tipo: "sinVerificar", titulo: "No se pudo verificar", detalle });
            } else {
                setResultado({ tipo: "rechazo", titulo: "No puede pasar", detalle });
            }
        } finally {
            libreDesde.current = Date.now() + pausa;
            ocupado.current = false;
            setVerificando(false);
        }
    };

    const alLeer = (leido: string) => {
        const codigo = leido.trim();
        if (!codigo) return;
        const ahora = Date.now();
        const ultima = ultimaLectura.current;
        if (codigo === ultima.codigo && ahora - ultima.vistoEn < OLVIDO_MS) {
            ultima.vistoEn = ahora; // sigue frente a la cámara
            return;
        }
        if (ocupado.current || ahora < libreDesde.current) {
            // Si sigue a la vista se verifica apenas se libere; el aviso queda solo si se fue antes
            if (codigo !== ultima.codigo) setOtroSinVerificar(true);
            return;
        }
        ultimaLectura.current = { codigo, vistoEn: ahora };
        verificar(codigo);
    };

    const porcentaje = resumen && resumen.capacidad > 0 ? Math.min(100, Math.round((resumen.ingresaron / resumen.capacidad) * 100)) : 0;

    return (
        <div className="grid items-start gap-6 px-3 sm:px-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            {/* ── RESULTADO Y CÁMARA ──────────────────────────────────────── */}
            <ContenedorDatos className="gap-4 p-3 sm:p-6">
                <div
                    role="status"
                    aria-live="assertive"
                    className={cn(
                        // En el celular, más compacto: tienen que verse juntos el resultado y la cámara
                        "flex min-h-28 items-center gap-3 rounded-2xl border p-4 transition-colors sm:min-h-32 sm:gap-4 sm:p-6",
                        resultado ? estilos[resultado.tipo].caja : "border-dashed border-gray-200 text-gray-400",
                    )}
                >
                    {resultado ? (
                        <>
                            {estilos[resultado.tipo].icono}
                            <div className="flex min-w-0 flex-col gap-1">
                                <span className="text-xl font-bold uppercase tracking-wide sm:text-2xl">{resultado.titulo}</span>
                                <span className="text-sm sm:text-base">{resultado.detalle}</span>
                            </div>
                        </>
                    ) : verificando ? (
                        <span className="flex w-full items-center justify-center gap-3 text-lg font-semibold text-slate-600">
                            <LoaderCircle className="h-6 w-6 animate-spin" />
                            Verificando…
                        </span>
                    ) : (
                        <span className="w-full text-center text-sm">Esperando el próximo ticket…</span>
                    )}
                </div>

                {otroSinVerificar && (
                    <p role="alert" className="rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 text-center font-semibold text-orange-900">
                        Hay otro ticket sin verificar: volvé a mostrarlo
                    </p>
                )}

                <LectorQr onLectura={alLeer} />
                <p className="flex items-center justify-center gap-2 text-center text-sm text-gray-500">
                    <ScanLine className="h-4 w-4 shrink-0 text-slate-400" />
                    Mostrá el código QR del ticket frente a la cámara
                </p>

                {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            </ContenedorDatos>

            {/* ── CONTADOR Y ÚLTIMOS INGRESOS ─────────────────────────────── */}
            <SiPuede permiso="accesos.ver">
                <ContenedorDatos className="gap-0">
                    <div className="flex flex-col gap-2 border-b border-gray-100 p-5">
                        <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">Ingresaron</span>
                        <div className="flex items-baseline gap-2">
                            <span className="text-3xl font-bold tabular-nums text-gray-900">{resumen?.ingresaron ?? "—"}</span>
                            {resumen && <span className="text-sm text-gray-500">de {resumen.capacidad} de capacidad</span>}
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${porcentaje}%` }} />
                        </div>
                    </div>

                    <div className="flex flex-col p-5">
                        <span className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">Últimos ingresos</span>
                        {ultimos.length === 0 ? (
                            <p className="py-4 text-sm text-gray-400">Todavía no ingresó nadie.</p>
                        ) : (
                            <ul className="flex max-h-96 flex-col divide-y divide-gray-100 overflow-y-auto text-sm">
                                {ultimos.map((acceso) => (
                                    <li key={acceso.id} className="flex items-center justify-between gap-3 py-2">
                                        <span className="text-gray-800">
                                            {acceso.ticket.entrada.descripcion} · N° {acceso.ticket.numero}
                                        </span>
                                        <span className="shrink-0 text-xs text-gray-500" title={`Registró ${acceso.usuario.nombre}`}>
                                            {horaArgentina(acceso.fechaHora)}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </ContenedorDatos>
            </SiPuede>
        </div>
    );
};

export default ControlAccesos;
