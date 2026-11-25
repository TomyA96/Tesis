import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CircleCheck, CircleX, LoaderCircle, RotateCcw } from "lucide-react";
import { RUTAS } from "../../../constantes/Rutas";
import Btn from "../../../ui/componentes/Btn";
import ContenedorDatos from "../../../ui/componentes/ContenedorDatos";
import FondoMosaico from "../../../ui/componentes/FondoMosaico";
import Textarea from "../../../ui/componentes/Textarea";
import Formulario from "../../../ui/componentes/Formulario";
import { formatPrecio } from "../../../utils/formatoPrecio";
import { fechaCortaConDia, horaArgentina } from "../../../utils/zonaHoraria";
import {
    getDevolucionCompra,
    pedirDevolucion,
    type CompraDevolucion,
    type EstadoReembolso,
    type TicketDevolucion,
} from "../../../services/reembolsosService";

const estadoSolicitud: Record<EstadoReembolso, string> = {
    Pendiente: "Devolución pedida: la estamos revisando",
    Procesado: "Devolución aprobada",
    Rechazado: "Devolución rechazada",
};

/*
    A esta pantalla llega el comprador online desde el link del mail que avisa
    que una jornada se suspendió (la URL trae "?orden=<id>&clave=<clave>"; la
    clave prueba que es su compra). Ve sus entradas, marca las que quiere
    devolver y confirma: quedan pendientes y un encargado las aprueba.

    Pedirla es opcional: si la jornada se reprograma, las entradas siguen
    valiendo para la fecha nueva. Las reglas (qué se puede devolver) las
    decide el backend: acá solo se muestra lo que dice.
*/
const DevolucionPage = () => {
    const [params] = useSearchParams();
    const idOrden = Number(params.get("orden"));
    const clave = params.get("clave") ?? "";
    const linkValido = Number.isInteger(idOrden) && idOrden > 0 && clave !== "";

    const [compra, setCompra] = useState<CompraDevolucion | null>(null);
    const [elegidos, setElegidos] = useState<number[]>([]);
    const [motivo, setMotivo] = useState("");
    const [error, setError] = useState("");
    const [errorCarga, setErrorCarga] = useState("");
    const [resultado, setResultado] = useState<{ solicitadas: number; monto: number } | null>(null);

    useEffect(() => {
        if (!linkValido) return;
        getDevolucionCompra(idOrden, clave)
            .then(setCompra)
            .catch((err) => setErrorCarga(err instanceof Error ? err.message : "No pudimos encontrar tu compra"));
    }, [idOrden, clave, linkValido]);

    const devolvibles = compra?.tickets.filter((t) => t.devolvible) ?? [];
    const total = devolvibles.filter((t) => elegidos.includes(t.id)).reduce((suma, t) => suma + Number(t.precio), 0);

    const alternar = (id: number) =>
        setElegidos((actuales) => (actuales.includes(id) ? actuales.filter((x) => x !== id) : [...actuales, id]));

    const onSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        if (elegidos.length === 0) {
            setError("Elegí al menos una entrada");
            return;
        }
        try {
            setResultado(await pedirDevolucion(idOrden, { clave, idsTickets: elegidos, motivo: motivo.trim() || undefined }));
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo pedir la devolución");
        }
    };

    return (
        <main className="relative isolate flex-1 bg-gray-300 flex justify-center p-4 md:p-8">
            <FondoMosaico />
            <ContenedorDatos className="max-w-2xl h-fit w-full p-6 md:p-8 gap-6">
                {!linkValido || errorCarga ? (
                    <Mensaje
                        icono={<CircleX className="h-12 w-12 text-red-600" />}
                        titulo="No encontramos tu compra"
                        texto={errorCarga || "El link no es válido. Usá el que te llegó por mail."}
                    />
                ) : !compra ? (
                    <Mensaje icono={<LoaderCircle className="h-12 w-12 animate-spin text-marca" />} titulo="Buscando tu compra…" texto="" />
                ) : resultado ? (
                    <Mensaje
                        icono={<CircleCheck className="h-12 w-12 text-green-600" />}
                        titulo="¡Listo! Pediste la devolución"
                        texto={`Pediste la devolución de ${resultado.solicitadas} entrada(s) por ${formatPrecio(resultado.monto)}. La vamos a revisar y nos vamos a comunicar con vos para devolverte la plata.`}
                    />
                ) : (
                    <>
                        <div className="flex flex-col items-center gap-3 text-center">
                            <RotateCcw className="h-12 w-12 text-marca" />
                            <h1 className="text-2xl font-bold text-noche">Pedir la devolución</h1>
                            <p className="text-gray-600">
                                {compra.orden.cliente ? `${compra.orden.cliente}, estas` : "Estas"} son las entradas de tu compra #{compra.orden.id}.
                                Si la jornada se reprograma, siguen valiendo para la nueva fecha: pedí la devolución solo si no vas a poder ir.
                            </p>
                        </div>

                        <Formulario onSubmit={onSubmit} className="gap-4">
                            <ul className="flex flex-col gap-2">
                                {compra.tickets.map((t) => (
                                    <FilaEntrada key={t.id} ticket={t} elegido={elegidos.includes(t.id)} onAlternar={() => alternar(t.id)} />
                                ))}
                            </ul>

                            {devolvibles.length > 0 ? (
                                <>
                                    <Textarea
                                        label="Comentario (opcional)"
                                        name="motivo"
                                        rows={2}
                                        maxLength={300}
                                        placeholder="Por ejemplo: no voy a poder ir en la nueva fecha"
                                        value={motivo}
                                        onChange={(e) => setMotivo(e.target.value)}
                                    />
                                    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                                    <Btn type="submit" disabled={elegidos.length === 0}>
                                        {elegidos.length === 0
                                            ? "Elegí las entradas a devolver"
                                            : `Pedir la devolución de ${elegidos.length} entrada(s) · ${formatPrecio(total)}`}
                                    </Btn>
                                </>
                            ) : (
                                <p className="rounded-lg bg-gray-50 px-4 py-3 text-center text-sm text-gray-600">
                                    No hay entradas de esta compra para devolver en este momento.
                                </p>
                            )}
                        </Formulario>
                    </>
                )}

                <Link to={RUTAS.publico.inicio} className="self-center text-sm font-medium text-marca hover:underline">
                    Volver al inicio
                </Link>
            </ContenedorDatos>
        </main>
    );
};

// Una entrada de la compra: con casilla si se puede devolver; si no, el motivo (o cómo va su solicitud)
const FilaEntrada = ({ ticket: t, elegido, onAlternar }: { ticket: TicketDevolucion; elegido: boolean; onAlternar: () => void }) => {
    const jornada = `${t.jornada.nombre ? `${t.jornada.nombre} · ` : ""}${fechaCortaConDia(t.jornada.fechaHoraInicio)} ${horaArgentina(t.jornada.fechaHoraInicio)}`;
    // Si ya tiene una solicitud (que no se rechazó), lo que importa es cómo va
    const nota = t.solicitud && t.solicitud !== "Rechazado" ? estadoSolicitud[t.solicitud] : t.motivoNoDevolvible;
    return (
        <li>
            <label
                className={`flex items-center gap-3 rounded-lg border px-4 py-3 ${
                    t.devolvible ? "cursor-pointer border-gray-200 hover:border-marca" : "border-gray-100 bg-gray-50 opacity-80"
                } ${elegido ? "border-marca bg-blue-50" : ""}`}
            >
                <input type="checkbox" className="h-4 w-4" checked={elegido} disabled={!t.devolvible} onChange={onAlternar} />
                <div className="flex flex-1 flex-col text-left">
                    <span className="font-semibold text-gray-900">
                        {t.lote} #{t.numero} · {formatPrecio(Number(t.precio))}
                    </span>
                    <span className="text-xs text-gray-500">
                        {t.evento} · {jornada} ({t.jornada.estado.toLowerCase()})
                    </span>
                    {!t.devolvible && nota && <span className="text-xs text-gray-500">{nota}</span>}
                    {t.devolvible && t.solicitud === "Rechazado" && (
                        <span className="text-xs text-amber-700">Te la rechazamos antes: podés volver a pedirla</span>
                    )}
                </div>
            </label>
        </li>
    );
};

const Mensaje = ({ icono, titulo, texto }: { icono: React.ReactNode; titulo: string; texto: string }) => (
    <div className="flex flex-col items-center gap-3 text-center">
        {icono}
        <h1 className="text-2xl font-bold text-noche">{titulo}</h1>
        {texto && <p className="text-gray-600">{texto}</p>}
    </div>
);

export default DevolucionPage;
