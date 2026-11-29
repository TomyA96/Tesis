import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import ContenedorDatos from "../../../ui/componentes/ContenedorDatos";
import ContenedorFiltros from "../../../ui/componentes/ContenedorFiltros";
import GenericTable from "../../../ui/componentes/GenericTable/GenericTable";
import type { Column } from "../../../ui/componentes/GenericTable/GenericTable.types";
import EncabezadoPagina from "../../../ui/componentes/EncabezadoPagina";
import Etiqueta, { type ColorEtiqueta } from "../../../ui/componentes/Etiqueta";
import Input from "../../../ui/componentes/Input";
import Select from "../../../ui/componentes/Select";
import Btn from "../../../ui/componentes/Btn";
import LinkBtn from "../../../ui/componentes/LinkBtn";
import Paginacion from "../../../ui/componentes/Paginacion";
import ReenviarEntradasModal from "../modales/ReenviarEntradasModal";
import DevolucionPagoModal from "../modales/DevolucionPagoModal";
import { nombreMedioDevolucion } from "../../../services/reembolsosService";
import { RUTAS } from "../../../constantes/Rutas";
import { useAuth } from "../../../context/AuthContext";
import { formatPrecio } from "../../../utils/formatoPrecio";
import { fechaCortaConDia, horaArgentina } from "../../../utils/zonaHoraria";
import type { EstadoOrden } from "../../../services/comprasService";
import {
    getOpcionesVentas,
    getOrdenesOnline,
    type FiltrosOrdenes,
    type OrdenOnline,
    type Pagina,
} from "../../../services/ventasService";

const colorEstado: Record<EstadoOrden, ColorEtiqueta> = {
    Aprobada: "verde",
    Pendiente: "ambar",
    Fallida: "rojo",
    Cancelada: "gris",
};

const fechaYHora = (valor: string) => `${fechaCortaConDia(valor)} ${horaArgentina(valor)}`;

// Arranca en las aprobadas: las pendientes y canceladas son compras que no se pagaron
const FILTROS_INICIALES: FiltrosOrdenes = { estado: "Aprobada" };

const columnas: Column<OrdenOnline>[] = [
    {
        key: "id",
        label: "Orden",
        render: (_, o) => (
            <div className="flex flex-col">
                <span className="font-semibold text-gray-900">#{o.id}</span>
                <span className="text-xs text-gray-500">{fechaYHora(o.fechaHora)}</span>
            </div>
        ),
    },
    {
        key: "cliente",
        label: "Cliente",
        render: (_, o) =>
            o.cliente ? (
                <div className="flex flex-col">
                    <span>{o.cliente.nombre}</span>
                    <span className="text-xs text-gray-500">DNI {o.cliente.dni}</span>
                    <span className="text-xs text-gray-500">{o.cliente.email}</span>
                </div>
            ) : (
                <span className="text-gray-400">—</span>
            ),
    },
    {
        key: "detalles",
        label: "Entradas",
        render: (_, o) => (
            <ul className="flex flex-col text-xs">
                {o.detalles.map((d, i) => (
                    <li key={i}>
                        {d.cantidad} × {d.entrada.descripcion}{" "}
                        <span className="text-gray-500">({fechaCortaConDia(d.entrada.jornada.fechaHoraInicio)})</span>
                    </li>
                ))}
            </ul>
        ),
    },
    {
        key: "total",
        label: "Total",
        render: (_, o) => formatPrecio(Number(o.total)),
    },
    {
        key: "estado",
        label: "Estado",
        render: (_, o) => (
            <div className="flex flex-col items-start gap-1">
                <Etiqueta color={colorEstado[o.estado]}>{o.estado}</Etiqueta>
                {/* Se cobró y no hay entradas: falta devolver, o ya se devolvió */}
                {o.pagoADevolverEn && !o.pagoDevueltoEn && (
                    <>
                        <Etiqueta color="rojo">A devolver</Etiqueta>
                        <span className="max-w-56 text-xs text-red-700">{o.pagoADevolverMotivo}</span>
                    </>
                )}
                {o.pagoDevueltoEn && (
                    <span className="text-xs text-gray-500">
                        Pago devuelto {fechaYHora(o.pagoDevueltoEn)}
                        {o.pagoDevueltoMedio && ` · ${nombreMedioDevolucion[o.pagoDevueltoMedio]}`}
                    </span>
                )}
            </div>
        ),
    },
    {
        key: "emailEnviadoEn",
        label: "Mail",
        render: (_, o) => {
            // Solo las aprobadas tienen entradas para mandar
            if (o.estado !== "Aprobada") return <span className="text-gray-400">—</span>;
            return o.emailEnviadoEn ? (
                <span className="text-xs text-gray-600">Enviado {fechaYHora(o.emailEnviadoEn)}</span>
            ) : (
                <Etiqueta color="rojo">No enviado</Etiqueta>
            );
        },
    },
];

/*
    Las compras online de un evento, una orden por fila. Desde acá se
    reenvían las entradas: por orden y no por ticket, porque si el mail no
    llegó no llegó ninguna de sus entradas. El filtro "Mail no enviado"
    muestra las que fallaron, para reenviarlas antes de que llame el cliente.
*/
const OrdenesOnlinePage = () => {
    const { idEvento } = useParams();
    const id = Number(idEvento);
    const { puede } = useAuth();
    const puedeReenviar = puede("compras.reenviar");
    const puedeDevolver = puede("reembolsos.aprobar");

    const [nombreEvento, setNombreEvento] = useState("");
    const [filtros, setFiltros] = useState<FiltrosOrdenes>(FILTROS_INICIALES);
    const [texto, setTexto] = useState("");
    const [datos, setDatos] = useState<(Pagina<OrdenOnline> & { pagosADevolver: number }) | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [aviso, setAviso] = useState("");
    const [reenviando, setReenviando] = useState<OrdenOnline | null>(null);
    const [devolviendo, setDevolviendo] = useState<OrdenOnline | null>(null);
    // Se incrementa para volver a pedir la página actual (después de reenviar)
    const [recarga, setRecarga] = useState(0);

    useEffect(() => {
        getOpcionesVentas(id)
            .then((o) => setNombreEvento(o.evento.nombre))
            .catch(() => undefined);
    }, [id]);

    useEffect(() => {
        const espera = setTimeout(() => {
            setFiltros((f) => (f.buscar === (texto.trim() || undefined) ? f : { ...f, buscar: texto.trim() || undefined, pagina: 1 }));
        }, 400);
        return () => clearTimeout(espera);
    }, [texto]);

    useEffect(() => {
        let vigente = true;
        getOrdenesOnline(id, filtros)
            .then((respuesta) => {
                if (!vigente) return;
                setDatos(respuesta);
                setError("");
            })
            .catch((err) => vigente && setError(err instanceof Error ? err.message : "No se pudieron cargar las órdenes"))
            .finally(() => vigente && setCargando(false));
        return () => {
            vigente = false;
        };
    }, [id, filtros, recarga]);

    const cambiar = (cambio: Partial<FiltrosOrdenes>) => {
        setCargando(true);
        setFiltros((f) => ({ ...f, ...cambio, pagina: 1 }));
    };

    return (
        <main className="flex flex-col gap-6 px-6 pb-8">
            <EncabezadoPagina
                volver={{ to: RUTAS.eventos.detalle(id), label: nombreEvento || "Volver al evento" }}
                icono={<CalendarDays />}
                seccion="Eventos"
                titulo="Órdenes online"
                detalle="Las compras hechas en la web y el envío de sus entradas por mail"
            />

            {aviso && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{aviso}</p>}
            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

            {datos && datos.pagosADevolver > 0 && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
                    <span>
                        <strong>
                            {datos.pagosADevolver === 1 ? "Hay 1 pago sin entradas" : `Hay ${datos.pagosADevolver} pagos sin entradas`}
                        </strong>{" "}
                        para devolver: se cobró y la compra no se completó.
                    </span>
                    {filtros.pago !== "aDevolver" && (
                        <Btn
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                setTexto("");
                                // Son órdenes canceladas o pendientes: se quitan los otros filtros
                                cambiar({ pago: "aDevolver", estado: undefined, mail: undefined, buscar: undefined });
                            }}
                        >
                            Ver
                        </Btn>
                    )}
                </div>
            )}

            <ContenedorDatos>
                <div className="mt-4 px-6">
                    <ContenedorFiltros>
                        <div className="flex flex-wrap items-end gap-4">
                            <Input
                                name="buscar"
                                label="Buscar"
                                type="search"
                                placeholder="N° de orden, nombre, DNI o email"
                                className="min-w-[300px]"
                                value={texto}
                                onChange={(e) => setTexto(e.target.value)}
                            />
                            <Select
                                label="Estado"
                                name="estado"
                                value={filtros.estado ?? ""}
                                onChange={(e) => cambiar({ estado: (e.target.value || undefined) as EstadoOrden | undefined })}
                                opciones={[
                                    { value: "", label: "Todas" },
                                    { value: "Aprobada", label: "Aprobadas" },
                                    { value: "Pendiente", label: "Pendientes de pago" },
                                    { value: "Cancelada", label: "Canceladas" },
                                    { value: "Fallida", label: "Fallidas" },
                                ]}
                            />
                            <Select
                                label="Mail de las entradas"
                                name="mail"
                                value={filtros.mail ?? ""}
                                onChange={(e) => cambiar({ mail: (e.target.value || undefined) as "si" | "no" | undefined })}
                                opciones={[
                                    { value: "", label: "Todos" },
                                    { value: "si", label: "Enviado" },
                                    { value: "no", label: "No enviado" },
                                ]}
                            />
                            <Select
                                label="Pagos sin entradas"
                                name="pago"
                                value={filtros.pago ?? ""}
                                onChange={(e) => {
                                    const pago = (e.target.value || undefined) as FiltrosOrdenes["pago"];
                                    // Al elegirlos se quita el filtro de estado: ninguno está aprobado
                                    cambiar(pago ? { pago, estado: undefined } : { pago });
                                }}
                                opciones={[
                                    { value: "", label: "Sin filtrar" },
                                    { value: "aDevolver", label: "A devolver" },
                                    { value: "devuelto", label: "Devueltos" },
                                ]}
                            />
                        </div>
                        <div className="flex items-end">
                            <Btn
                                variant="outline"
                                className="min-w-[120px]"
                                onClick={() => {
                                    setTexto("");
                                    cambiar({ ...FILTROS_INICIALES, mail: undefined, pago: undefined, buscar: undefined });
                                }}
                            >
                                Limpiar filtros
                            </Btn>
                        </div>
                    </ContenedorFiltros>
                </div>

                {datos && (
                    <p className="px-6 pb-3 text-sm text-gray-600">
                        <strong className="text-gray-900">{datos.total}</strong> {datos.total === 1 ? "orden" : "órdenes"}
                        {cargando && <span className="ml-2 text-gray-400">Actualizando…</span>}
                    </p>
                )}

                {!datos && cargando ? (
                    <p className="px-6 py-10 text-center text-sm text-gray-500">Cargando…</p>
                ) : (
                    <GenericTable<OrdenOnline>
                        columns={columnas}
                        data={datos?.items ?? []}
                        actions={
                            puedeReenviar || puedeDevolver
                                ? (o) => (
                                      <>
                                          {puedeReenviar && o.estado === "Aprobada" && (
                                              <Btn
                                                  variant="outline"
                                                  size="sm"
                                                  onClick={() => {
                                                      setAviso("");
                                                      setReenviando(o);
                                                  }}
                                              >
                                                  Reenviar entradas
                                              </Btn>
                                          )}
                                          {/* Devolver entradas de esta compra (por ejemplo, si se compró dos veces) */}
                                          {puedeDevolver && o.estado === "Aprobada" && Number(o.total) > 0 && (
                                              <LinkBtn to={`${RUTAS.eventos.reembolsos(id)}?orden=${o.id}`} variant="outline" size="sm">
                                                  Reembolsar
                                              </LinkBtn>
                                          )}
                                          {puedeDevolver && o.pagoADevolverEn && !o.pagoDevueltoEn && (
                                              <Btn
                                                  size="sm"
                                                  className="whitespace-nowrap"
                                                  onClick={() => {
                                                      setAviso("");
                                                      setDevolviendo(o);
                                                  }}
                                              >
                                                  Registrar devolución
                                              </Btn>
                                          )}
                                      </>
                                  )
                                : undefined
                        }
                    />
                )}

                {datos && (
                    <Paginacion
                        pagina={datos.pagina}
                        porPagina={datos.porPagina}
                        total={datos.total}
                        onCambiar={(pagina) => {
                            setCargando(true);
                            setFiltros((f) => ({ ...f, pagina }));
                        }}
                    />
                )}
            </ContenedorDatos>

            {devolviendo && (
                <DevolucionPagoModal
                    orden={devolviendo}
                    onCerrar={() => setDevolviendo(null)}
                    onRegistrada={(texto) => {
                        setDevolviendo(null);
                        setAviso(texto);
                        setRecarga((n) => n + 1);
                    }}
                />
            )}

            {reenviando && (
                <ReenviarEntradasModal
                    orden={reenviando}
                    onCerrar={() => setReenviando(null)}
                    onReenviadas={(texto) => {
                        setReenviando(null);
                        setAviso(texto);
                        setRecarga((n) => n + 1);
                    }}
                />
            )}
        </main>
    );
};

export default OrdenesOnlinePage;
