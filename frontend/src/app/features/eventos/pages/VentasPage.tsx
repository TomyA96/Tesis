import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import ContenedorDatos from "../../../ui/componentes/ContenedorDatos";
import GenericTable from "../../../ui/componentes/GenericTable/GenericTable";
import type { Column } from "../../../ui/componentes/GenericTable/GenericTable.types";
import EncabezadoPagina from "../../../ui/componentes/EncabezadoPagina";
import Etiqueta, { type ColorEtiqueta } from "../../../ui/componentes/Etiqueta";
import Paginacion from "../../../ui/componentes/Paginacion";
import { RUTAS } from "../../../constantes/Rutas";
import FiltroVentas from "../componentes/FiltroVentas";
import { formatPrecio } from "../../../utils/formatoPrecio";
import { fechaCortaConDia, horaArgentina } from "../../../utils/zonaHoraria";
import {
    getOpcionesVentas,
    getTicketsVendidos,
    nombreCanal,
    type EstadoVendido,
    type FiltrosTickets,
    type OpcionesVentas,
    type Pagina,
    type TicketVendido,
} from "../../../services/ventasService";

const colorEstado: Record<EstadoVendido, ColorEtiqueta> = {
    Vendido: "azul",
    Usado: "verde",
    Reembolsado: "gris",
};

const fechaYHora = (valor: string) => `${fechaCortaConDia(valor)} ${horaArgentina(valor)}`;

// De dónde salió el ticket: la orden online, quién lo vendió en la boletería o qué local
const origen = (t: TicketVendido) => {
    if (t.canal === "Online") return t.idOrden ? `Orden #${t.idOrden}` : "";
    if (t.canal === "Puerta") return t.vendedor ?? "";
    return t.puntoVenta ?? "";
};

const columnas: Column<TicketVendido>[] = [
    {
        key: "numero",
        label: "Ticket",
        render: (_, t) => (
            <div className="flex flex-col">
                <span className="font-semibold text-gray-900">#{t.numero}</span>
                <span className="text-xs text-gray-500">{t.lote.descripcion}</span>
            </div>
        ),
    },
    {
        key: "canal",
        label: "Canal",
        render: (_, t) => (
            <div className="flex flex-col">
                <span>{nombreCanal[t.canal]}</span>
                <span className="text-xs text-gray-500">{origen(t)}</span>
            </div>
        ),
    },
    {
        key: "comprador",
        label: "Comprador",
        render: (_, t) =>
            t.comprador ? (
                <div className="flex flex-col">
                    <span>{t.comprador.nombre}</span>
                    <span className="text-xs text-gray-500">DNI {t.comprador.dni}</span>
                </div>
            ) : (
                // Los físicos no tienen comprador registrado
                <span className="text-gray-400">—</span>
            ),
    },
    {
        key: "fechaVenta",
        label: "Venta",
        render: (_, t) =>
            t.fechaVenta ? (
                // De un local no se sabe cuándo se vendió: lo que hay es la fecha en que lo rindió
                t.canal === "Local" ? (
                    <div className="flex flex-col">
                        <span className="text-xs text-gray-500">Rendido</span>
                        <span>{fechaYHora(t.fechaVenta)}</span>
                    </div>
                ) : (
                    fechaYHora(t.fechaVenta)
                )
            ) : (
                <span className="text-amber-700" title="Se usó en la puerta, pero el local todavía no lo rindió">
                    Sin rendir
                </span>
            ),
    },
    {
        key: "precio",
        label: "Precio",
        render: (_, t) => formatPrecio(Number(t.precio)),
    },
    {
        key: "estado",
        label: "Estado",
        render: (_, t) => (
            <div className="flex flex-col items-start gap-1">
                <Etiqueta color={colorEstado[t.estado]}>{t.estado}</Etiqueta>
                {t.fechaIngreso && <span className="text-xs text-gray-500">Ingresó {fechaYHora(t.fechaIngreso)}</span>}
            </div>
        ),
    },
];

/*
    Los tickets vendidos de una jornada, uno por fila y sin acciones: para
    consultar qué se vendió, por dónde y si ya se usó (los totales de todo el
    evento están en su informe). Los tickets que un local todavía no
    rindió no aparecen (no se sabe si se vendieron), salvo que ya se hayan
    usado en la puerta. Las compras online, con su reenvío de entradas,
    están en la pantalla de órdenes online.
*/
const VentasPage = () => {
    const { idEvento, idJornada: parametroJornada } = useParams();
    const id = Number(idEvento);
    const idJornada = Number(parametroJornada);

    const [opciones, setOpciones] = useState<OpcionesVentas | null>(null);
    const [filtros, setFiltros] = useState<FiltrosTickets>({ idJornada });
    const [texto, setTexto] = useState("");
    const [datos, setDatos] = useState<(Pagina<TicketVendido> & { monto: string }) | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        getOpcionesVentas(id)
            .then(setOpciones)
            .catch((err) => setError(err instanceof Error ? err.message : "No se pudo cargar el evento"));
    }, [id]);

    // La búsqueda se aplica cuando se deja de escribir un momento: no una consulta por cada letra
    useEffect(() => {
        const espera = setTimeout(() => {
            setFiltros((f) => (f.buscar === (texto.trim() || undefined) ? f : { ...f, buscar: texto.trim() || undefined, pagina: 1 }));
        }, 400);
        return () => clearTimeout(espera);
    }, [texto]);

    useEffect(() => {
        // Si cambian los filtros antes de que llegue la respuesta anterior, esa respuesta ya no sirve
        let vigente = true;
        getTicketsVendidos(id, filtros)
            .then((respuesta) => {
                if (!vigente) return;
                setDatos(respuesta);
                setError("");
            })
            .catch((err) => vigente && setError(err instanceof Error ? err.message : "No se pudieron cargar las ventas"))
            .finally(() => vigente && setCargando(false));
        return () => {
            vigente = false;
        };
    }, [id, filtros]);

    // Cualquier filtro nuevo vuelve a la primera página
    const cambiar = (cambio: Partial<FiltrosTickets>) => {
        setCargando(true);
        setFiltros((f) => ({ ...f, ...cambio, pagina: 1 }));
    };
    const limpiar = () => {
        setTexto("");
        cambiar({ idEntrada: undefined, estado: undefined, canal: undefined, buscar: undefined });
    };

    const jornada = opciones?.jornadas.find((j) => j.id === idJornada);

    return (
        <main className="flex flex-col gap-6 px-6 pb-8">
            <EncabezadoPagina
                volver={{ to: RUTAS.eventos.jornada(id, idJornada), label: jornada?.nombre ?? "Volver a la jornada" }}
                icono={<CalendarDays />}
                seccion="Eventos"
                titulo="Ventas de la jornada"
                detalle={
                    jornada
                        ? `${opciones?.evento.nombre} · ${jornada.nombre ?? "Jornada"} ${fechaCortaConDia(jornada.fechaHoraInicio)}. Online, boletería y puntos de venta (los ya rendidos)`
                        : "Los tickets vendidos online, en la boletería y por los puntos de venta (los ya rendidos)"
                }
            />

            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

            <ContenedorDatos>
                {opciones && (
                    <div className="mt-4 px-6">
                        <FiltroVentas
                            opciones={opciones}
                            filtros={filtros}
                            texto={texto}
                            onTexto={setTexto}
                            onCambio={cambiar}
                            onLimpiar={limpiar}
                        />
                    </div>
                )}

                {datos && (
                    <p className="px-6 pb-3 text-sm text-gray-600">
                        <strong className="text-gray-900">{datos.total}</strong> {datos.total === 1 ? "ticket" : "tickets"} ·{" "}
                        <strong className="text-gray-900">{formatPrecio(Number(datos.monto))}</strong>
                        {cargando && <span className="ml-2 text-gray-400">Actualizando…</span>}
                    </p>
                )}

                {!datos && cargando ? (
                    <p className="px-6 py-10 text-center text-sm text-gray-500">Cargando…</p>
                ) : (
                    <GenericTable<TicketVendido> columns={columnas} data={datos?.items ?? []} />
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
        </main>
    );
};

export default VentasPage;
