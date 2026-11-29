import Header from "../../../ui/componentes/Header";
import ContenedorDatos from "../../../ui/componentes/ContenedorDatos";
import GenericTable from "../../../ui/componentes/GenericTable/GenericTable";
import Btn from "../../../ui/componentes/Btn";
import LinkBtn from "../../../ui/componentes/LinkBtn";
import { formatPrecio } from "../../../utils/formatoPrecio";
import Etiqueta from "../../../ui/componentes/Etiqueta";
import ListarProductosEvento from "../componentes/ListarProductosEvento";
import { useEffect, useState } from "react";
import GastoModal from "../modales/GastoModal";
import IngresoModal from "../modales/IngresoModal";
import ModificarListaModal from "../modales/ModificarListaModal";
import { CalendarDays, PencilLine } from "lucide-react";
import EncabezadoPagina from "../../../ui/componentes/EncabezadoPagina";
import { RUTAS } from "../../../constantes/Rutas";
import { useParams } from "react-router-dom";
import { getEvento, type Evento } from "../../../services/eventosService";
import {
    getGastosEvento,
    getIngresosEvento,
    deleteGasto,
    deleteIngreso,
    type GastoEvento,
    type IngresoEvento,
} from "../../../services/movimientoFinancieroService";
import ConfirmarAccion from "../../../ui/componentes/ConfirmarAccion";
import { getRubros, type Rubro } from "../../../services/rubrosService";
import { getProveedores, type Proveedor } from "../../../services/proveedoresService";
import { getFuentesIngreso, type FuenteIngreso } from "../../../services/fuentesIngresoService";
import { columnasGastos, columnasIngresos } from "../movimientos.columns";
import { coloresEstadoEvento } from "../../eventos/eventos.columns";
import { fechaArgentina } from "../../../utils/zonaHoraria";
import { getProductos, getProductosEvento, type Producto } from "../../../services/productosService";
import SiPuede from "../../../ui/navegacion/SiPuede";
import { useAuth } from "../../../context/AuthContext";
import { cuentasCerradas } from "../administracion.config";

// ── UN SOLO TIPO DE MODAL ──────────────────────────────────────────────────────
// En lugar de 4 estados separados, uno solo controla todos los modales.
// Mismo patrón que Usuarios.tsx y otras páginas del sistema.
type ModalAdministrar =
    | "nuevoGasto"
    | "editarGasto"
    | "eliminarGasto"
    | "nuevoIngreso"
    | "editarIngreso"
    | "eliminarIngreso"
    | "modificarLista"
    | null;

// ── PÁGINA PRINCIPAL ───────────────────────────────────────────────────────────
const AdministrarEventoPage = () => {
    // Solo se pide y se muestra lo que el usuario puede ver
    const { puede, esAdministrador } = useAuth();
    const veGastos = puede("gastos.ver");
    const veIngresos = puede("ingresos.ver");
    const veProductos = puede("productos.ver");
    const veRubros = puede("rubros.ver");
    const veProveedores = puede("proveedores.ver");
    const veFuentes = puede("fuentes.ver");
    // El id llega por la URL: /eventos/:idEvento/administracion
    const { idEvento } = useParams();
    const id = Number(idEvento);

    
    const [modalActivo, setModalActivo] = useState<ModalAdministrar>(null);
    const [evento, setEvento] = useState<Evento | null>(null);
    const [gastos, setGastos] = useState<GastoEvento[]>([]);
    const [ingresos, setIngresos] = useState<IngresoEvento[]>([]);
    const [rubros, setRubros] = useState<Rubro[]>([]);
    const [proveedores, setProveedores] = useState<Proveedor[]>([]);
    const [fuentes, setFuentes] = useState<FuenteIngreso[]>([]);
    // Catálogo completo (para el modal) y los que el evento tiene asignados (para la lista)
    const [productos, setProductos] = useState<Producto[]>([]);
    const [productosEvento, setProductosEvento] = useState<Producto[]>([]);

    const [gastoSeleccionado, setGastoSeleccionado] = useState<GastoEvento | null>(null);
    const [ingresoSeleccionado, setIngresoSeleccionado] = useState<IngresoEvento | null>(null);
    const [error, setError] = useState("");
    // Si el evento no se pudo cargar (por ejemplo, no existe), con el id de la dirección que falló
    const [sinEvento, setSinEvento] = useState<{ id: string | undefined; motivo: string } | null>(null);

    /*
        Qué admite el evento según su estado, igual que el servidor: la lista de
        productos solo se arma con el evento activo; los gastos e ingresos, desde
        que se publica y también ya finalizado (hay pagos que llegan después).
        Pasados 3 meses las cuentas se cierran y solo el Administrador toca algo.
        Mientras no cargó el evento no se ofrece ninguna de las dos cosas.
    */
    const puedeModificarLista = evento?.estado === "Activo";
    const cerradas = !!evento && cuentasCerradas(evento.fechaHoraFin);
    const bloqueadas = cerradas && !esAdministrador;
    const admiteMovimientos = !!evento && evento.estado !== "Borrador" && !bloqueadas;

    // Separadas para poder recargar solo la tabla que cambió después de registrar
    const cargarGastos = () =>
        getGastosEvento(id)
            .then(setGastos)
            .catch(() => setError("No se pudieron cargar los gastos del evento"));

    const cargarIngresos = () =>
        getIngresosEvento(id)
            .then(setIngresos)
            .catch(() => setError("No se pudieron cargar los ingresos del evento"));

    const cargarProductosEvento = () =>
        getProductosEvento(id)
            .then(setProductosEvento)
            .catch(() => setError("No se pudieron cargar los productos del evento"));

    useEffect(() => {
        getEvento(id)
            .then(setEvento)
            .catch((err) => setSinEvento({ id: idEvento, motivo: err instanceof Error ? err.message : "No se pudo cargar el evento" }));
        if (veGastos) cargarGastos();
        if (veIngresos) cargarIngresos();
        if (veProductos) cargarProductosEvento();
    }, [id, idEvento, veGastos, veIngresos, veProductos]);

    // Catálogos que usan los formularios de gasto e ingreso
    useEffect(() => {
        if (veRubros) getRubros().then(setRubros).catch(() => setError("No se pudieron cargar los rubros"));
        if (veProveedores) getProveedores().then(setProveedores).catch(() => setError("No se pudieron cargar los proveedores"));
        if (veFuentes) getFuentesIngreso().then(setFuentes).catch(() => setError("No se pudieron cargar las fuentes de ingreso"));
        if (veProductos) getProductos().then(setProductos).catch(() => setError("No se pudieron cargar los productos"));
    }, [veRubros, veProveedores, veFuentes, veProductos]);

    // Sin evento no hay nada que administrar: se dice por qué, en vez de mostrar tablas vacías
    if (sinEvento && sinEvento.id === idEvento) {
        return (
            <main className="flex flex-col gap-6 px-6 pb-8">
                <ContenedorDatos className="flex flex-col items-center gap-4 p-10 text-center">
                    <h2 role="alert" className="text-lg font-semibold text-gray-800">{sinEvento.motivo}</h2>
                    <LinkBtn variant="outline" to={RUTAS.administracion.inicio}>
                        Volver a Administración
                    </LinkBtn>
                </ContenedorDatos>
            </main>
        );
    }

    return (
        <main className="flex flex-col gap-6 px-6 pb-8">

            {/* ── MODALES ─────────────────────────────────────────────────────
                Agrupados arriba, fuera del layout visual.
                Se renderizan siempre pero solo se muestran cuando isOpen es true.
            ──────────────────────────────────────────────────────────────────── */}
            {/* El mismo modal sirve para crear y editar: con registro edita, sin registro crea */}
            <GastoModal
                isOpen={modalActivo === "nuevoGasto" || modalActivo === "editarGasto"}
                closeModal={() => setModalActivo(null)}
                idEvento={id}
                rubros={rubros}
                proveedores={proveedores}
                registro={modalActivo === "editarGasto" ? gastoSeleccionado ?? undefined : undefined}
                onSaved={cargarGastos}
            />
            <IngresoModal
                isOpen={modalActivo === "nuevoIngreso" || modalActivo === "editarIngreso"}
                closeModal={() => setModalActivo(null)}
                idEvento={id}
                rubros={rubros}
                fuentes={fuentes}
                registro={modalActivo === "editarIngreso" ? ingresoSeleccionado ?? undefined : undefined}
                onSaved={cargarIngresos}
            />
            <ConfirmarAccion
                isOpen={modalActivo === "eliminarGasto"}
                title="Eliminar gasto"
                mensaje="Desea confirmar la eliminación del gasto"
                entidad={gastoSeleccionado ? `${gastoSeleccionado.rubro} - ${formatPrecio(Number(gastoSeleccionado.monto))}` : ""}
                onConfirmar={async () => {
                    if (!gastoSeleccionado) return;
                    await deleteGasto(gastoSeleccionado.id);
                    await cargarGastos();
                    setModalActivo(null);
                }}
                onCancelar={() => setModalActivo(null)}
            />
            <ConfirmarAccion
                isOpen={modalActivo === "eliminarIngreso"}
                title="Eliminar ingreso"
                mensaje="Desea confirmar la eliminación del ingreso"
                entidad={ingresoSeleccionado ? `${ingresoSeleccionado.rubro} - ${formatPrecio(Number(ingresoSeleccionado.monto))}` : ""}
                onConfirmar={async () => {
                    if (!ingresoSeleccionado) return;
                    await deleteIngreso(ingresoSeleccionado.id);
                    await cargarIngresos();
                    setModalActivo(null);
                }}
                onCancelar={() => setModalActivo(null)}
            />
            <ModificarListaModal
                isOpen={modalActivo === "modificarLista"}
                closeModal={() => setModalActivo(null)}
                idEvento={id}
                productos={productos}
                asignados={productosEvento}
                onSaved={cargarProductosEvento}
            />

            {/* ── HEADER DEL EVENTO ─────────────────────────────────────────── */}
            <EncabezadoPagina
                volver={{ to: RUTAS.administracion.inicio, label: "Administración" }}
                icono={<PencilLine />}
                seccion="Administración"
                titulo={evento?.nombre ?? "Cargando evento..."}
                etiqueta={evento && <Etiqueta color={coloresEstadoEvento[evento.estado]}>{evento.estado}</Etiqueta>}
                detalle={
                    evento && (
                        <span className="inline-flex items-center gap-1.5">
                            <CalendarDays className="h-4 w-4" />
                            {fechaArgentina(evento.fechaHoraInicio)}
                        </span>
                    )
                }
            />
            {error && <p className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
            {/* Se explica por qué faltan los botones, y al Administrador se le avisa que está tocando cuentas cerradas */}
            {cerradas && (veGastos || veIngresos) && (
                <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
                    Cuentas cerradas: pasaron más de 3 meses desde la última jornada.{" "}
                    {esAdministrador
                        ? "Como Administrador todavía podés corregirlas: los cambios modifican los informes y quedan en la auditoría."
                        : "Solo el Administrador puede agregar, modificar o eliminar gastos e ingresos."}
                </p>
            )}

            {/* ── LAYOUT PRINCIPAL ────────────────────────────────────────────
                Las tablas necesitan todo el ancho: con los productos al costado,
                en una notebook "Modificar" y "Eliminar" quedaban escondidos.
                Por eso van lado a lado solo en pantallas anchas (desde 1700px,
                donde entran las dos cosas); en las demás, los productos abajo.
            ──────────────────────────────────────────────────────────────────── */}
            <div className="flex flex-col min-[1700px]:flex-row gap-6">

                {/* ── COLUMNA IZQUIERDA: GASTOS + INGRESOS ──────────────────── */}
                <div className="flex flex-col gap-6 flex-1 min-w-0">

                    {/* GASTOS */}
                    <SiPuede permiso="gastos.ver">
                        <ContenedorDatos>
                            <Header
                                titulo="Gastos"
                                action={admiteMovimientos &&
                                    <SiPuede permiso={["gastos.crear", "rubros.ver", "proveedores.ver"]}>
                                        <Btn size="sm" variant="outline" onClick={() => setModalActivo("nuevoGasto")}>
                                            + Gasto
                                        </Btn>
                                    </SiPuede>
                                }
                            />
                            <GenericTable<GastoEvento>
                                columns={columnasGastos}
                                data={gastos}
                                actions={!evento || bloqueadas || (!(puede("gastos.editar") && veRubros && veProveedores) && !puede("gastos.eliminar")) ? undefined : (row) => (
                                    <div className="flex gap-2">
                                        <SiPuede permiso={["gastos.editar", "rubros.ver", "proveedores.ver"]}>
                                            <Btn variant="outline" size="sm" onClick={() => {
                                                setGastoSeleccionado(row);
                                                setModalActivo("editarGasto");
                                            }}>
                                                Modificar
                                            </Btn>
                                        </SiPuede>
                                        <SiPuede permiso="gastos.eliminar">
                                            <Btn variant="danger" size="sm" onClick={() => {
                                                setGastoSeleccionado(row);
                                                setModalActivo("eliminarGasto");
                                            }}>
                                                Eliminar
                                            </Btn>
                                        </SiPuede>
                                    </div>
                                )}
                            />
                        </ContenedorDatos>
                    </SiPuede>

                    {/* INGRESOS */}
                    <SiPuede permiso="ingresos.ver">
                        <ContenedorDatos>
                            <Header
                                titulo="Ingresos"
                                action={admiteMovimientos &&
                                    <SiPuede permiso={["ingresos.crear", "rubros.ver", "fuentes.ver"]}>
                                        <Btn size="sm" variant="outline" onClick={() => setModalActivo("nuevoIngreso")}>
                                            + Ingreso
                                        </Btn>
                                    </SiPuede>
                                }
                            />
                            <GenericTable<IngresoEvento>
                                columns={columnasIngresos}
                                data={ingresos}
                                actions={!evento || bloqueadas || (!(puede("ingresos.editar") && veRubros && veFuentes) && !puede("ingresos.eliminar")) ? undefined : (row) => (
                                    <div className="flex gap-2">
                                        <SiPuede permiso={["ingresos.editar", "rubros.ver", "fuentes.ver"]}>
                                            <Btn variant="outline" size="sm" onClick={() => {
                                                setIngresoSeleccionado(row);
                                                setModalActivo("editarIngreso");
                                            }}>
                                                Modificar
                                            </Btn>
                                        </SiPuede>
                                        <SiPuede permiso="ingresos.eliminar">
                                            <Btn variant="danger" size="sm" onClick={() => {
                                                setIngresoSeleccionado(row);
                                                setModalActivo("eliminarIngreso");
                                            }}>
                                                Eliminar
                                            </Btn>
                                        </SiPuede>
                                    </div>
                                )}
                            />
                        </ContenedorDatos>
                    </SiPuede>

                </div>

                {/* ── PRODUCTOS: a la derecha o abajo ───────────────────────────
                    Sin permiso no queda ni la columna: las tablas usan ese lugar
                */}
                <SiPuede permiso="productos.ver">
                    <div className="w-full min-[1700px]:w-80">
                        <ContenedorDatos>
                            <Header
                                titulo="Lista de Productos"
                                action={puedeModificarLista &&
                                    <SiPuede permiso="productos.asignar">
                                        <Btn
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setModalActivo("modificarLista")}
                                        >
                                            Modificar lista
                                        </Btn>
                                    </SiPuede>
                                }
                            />
                            <div className="p-4">
                                {/* A quien arma listas se le explica por qué ya no está el botón */}
                                {evento?.estado === "Finalizado" && (
                                    <SiPuede permiso="productos.asignar">
                                        <p className="mb-3 px-1 text-sm text-gray-500">
                                            Evento finalizado: la lista ya no se puede modificar.
                                        </p>
                                    </SiPuede>
                                )}
                                <ListarProductosEvento items={productosEvento} />
                            </div>
                        </ContenedorDatos>
                    </div>
                </SiPuede>

            </div>
        </main>
    );
};

export default AdministrarEventoPage;
