import EncabezadoPagina from "../../../ui/componentes/EncabezadoPagina";
import { PencilLine } from "lucide-react";
import ContenedorDatos from "../../../ui/componentes/ContenedorDatos";
import CardEvent from "../componentes/CardEvent";
import LinkBtn from "../../../ui/componentes/LinkBtn";
import { RUTAS } from "../../../constantes/Rutas";
import { useEffect, useMemo, useState } from "react";
import { getEventosPublicados, type Evento } from "../../../services/eventosService";
import { cn } from "../../../../lib/cn";
import { fechaArgentina } from "../../../utils/zonaHoraria";
import DropdownAnio from "../../../ui/componentes/DropdownAnio";
import { cargarAñosEventos } from "../../../utils/cargarAñosEventos";
import { getRubros, type Rubro } from "../../../services/rubrosService";
import { getProveedores, type Proveedor } from "../../../services/proveedoresService";
import AccionesCardEvento from "../componentes/AccionesCardEvento";
import AgregarProductosAEventos from "../componentes/AgregarProductosAEventos";
import { getFuentesIngreso, type FuenteIngreso } from "../../../services/fuentesIngresoService";
import SiPuede from "../../../ui/navegacion/SiPuede";
import { useAuth } from "../../../context/AuthContext";
import { puedeLeer } from "../../../utils/lecturas";
import { PERMISOS_DE_MOVIMIENTOS } from "../administracion.config";

type ErrorDeCarga = {
    proveedores: string;
    rubrosError: string;
    fuentesError: string;
}


const AdministracionHomePage = () => {
    // Solo se piden las listas que el usuario puede usar (ver utils/lecturas.ts)
    const { puede } = useAuth();
    const veRubros = puedeLeer(puede, "rubros");
    const veProveedores = puedeLeer(puede, "proveedores");
    const veFuentes = puedeLeer(puede, "fuentes");
    // Quien solo trabaja con los productos no tiene nada que ver con gastos ni ingresos
    const titulo = PERMISOS_DE_MOVIMIENTOS.some(puede) ? "Gastos e ingresos por evento" : "Productos por evento";
    const añoActual = new Date().getFullYear();
    const [añoSeleccionado, setAñoSeleccionado] = useState<number>(añoActual);
    const [rubros, setRubros] = useState<Rubro[]>([])
    const [proveedores, setProveedores] = useState<Proveedor[]>([])
    const [fuentes, setFuentes] = useState<FuenteIngreso[]>([])
    const [eventos, setEventos] = useState<Evento[]>([]);
    const [error, setError] = useState<string>("");
    const [errorDeCarga, setErrorDeCarga] = useState<ErrorDeCarga>({rubrosError: "", proveedores: "", fuentesError: ""})

    // Resultado de "Asignar productos a eventos": se ve unos segundos y se va solo
    const [aviso, setAviso] = useState("");
    useEffect(() => {
        if (!aviso) return;
        const temporizador = setTimeout(() => setAviso(""), 8000);
        return () => clearTimeout(temporizador);
    }, [aviso]);

    const eventosDelAño = useMemo(
        () => eventos.filter(
            (evento) => new Date(evento.fechaHoraInicio).getFullYear() === añoSeleccionado),
        [eventos, añoSeleccionado]);

    useEffect(() => {
        setError("");
        getEventosPublicados()
            .then((response) => setEventos(response))
            .catch(() => setError("No se pudieron cargar los eventos"));
    }, []);

    useEffect(() => {
    if (!veRubros) return;
    getRubros()
        .then((response) => setRubros(response))
        .catch(() => setErrorDeCarga((prev) => ({ ...prev, rubrosError: "No se pudieron cargar los rubros" })))
}, [veRubros]);

useEffect(() => {
    if (!veProveedores) return;
    getProveedores()
        .then((response) => setProveedores(response))
        .catch(() => setErrorDeCarga((prev) => ({ ...prev, proveedores: "No se pudieron cargar los proveedores" })))
}, [veProveedores]);

useEffect(() => {
    if (!veFuentes) return;
    getFuentesIngreso()
        .then((response) => setFuentes(response))
        .catch(() => setErrorDeCarga((prev) => ({ ...prev, fuentesError: "No se pudieron cargar las fuentes de ingreso" })))
}, [veFuentes]);

    return (
        <main className="flex flex-col gap-6 px-6 pb-8">
            <EncabezadoPagina
                icono={<PencilLine />}
                seccion="Administración"
                titulo={titulo}
                acciones={
                    <>
                        <SiPuede permiso={["productos.ver", "productos.asignar"]}>
                            <AgregarProductosAEventos eventos={eventos} onAgregados={setAviso} />
                        </SiPuede>
                        <DropdownAnio
                            años={cargarAñosEventos(eventos, añoActual)}
                            value={añoSeleccionado}
                            onChange={setAñoSeleccionado}
                        />
                    </>
                }
            />
            {aviso && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{aviso}</p>}
            {/* Si falla rubros, proveedores o fuentes, no se van a poder cargar movimientos */}
            {Object.values(errorDeCarga).filter(Boolean).map((mensaje) => (
                <p key={mensaje} role="alert" className="text-sm text-red-600">{mensaje}</p>
            ))}
            <ContenedorDatos className="md:max-h-[800px]" >
                <div className="flex flex-col md:flex-row">
                    <div className={cn("flex-1 max-h-[650px] overflow-y-auto overflow-x-hidden gap-6 p-4 ", eventosDelAño.length > 0 ? 'flex flex-wrap content-start gap-6 justify-center' : 'flex flex-col justify-center items-center')}>
                        {error && <p className="text-red-500">{error}</p>}
                        {eventosDelAño.length > 0 ? (
                            eventosDelAño.map((evento) => (
                                <CardEvent key={evento.id}
                                    nombre={evento.nombre}
                                    fecha={fechaArgentina(evento.fechaHoraInicio)}
                                    estado={evento.estado}
                                    acciones={
                                        <AccionesCardEvento
                                            idEvento={evento.id}
                                            finDelEvento={evento.fechaHoraFin}
                                            rubros={rubros}
                                            proveedores={proveedores}
                                            fuentes={fuentes}
                                        />
                                    }
                                />
                            ))
                        ) : (
                                <p className="text-gray-500">No hay eventos registrados para el año {añoSeleccionado}.</p>
                        )}
                    </div>
                    <div className="order-first flex flex-col items-center gap-4 border-b border-gray-100 px-8 py-5 md:order-none md:my-5 md:w-fit md:border-b-0 md:border-l md:py-0">
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">
                                Administrar
                        </p>
                        <SiPuede permiso="productos.ver">
                            <LinkBtn className="w-[150px]" variant="outline" size="sm" to={RUTAS.administracion.productos}>
                                Productos
                            </LinkBtn>
                        </SiPuede>
                        <SiPuede permiso="proveedores.ver">
                            <LinkBtn className="w-[150px]" variant="outline" size="sm" to={RUTAS.administracion.proveedores}>
                                Proveedores
                            </LinkBtn>
                        </SiPuede>
                        <SiPuede permiso="fuentes.ver">
                            <LinkBtn className="w-[150px]" variant="outline" size="sm" to={RUTAS.administracion.fuentesIngreso}>
                                Fuentes de ingreso
                            </LinkBtn>
                        </SiPuede>
                        <SiPuede permiso="rubros.ver">
                            <LinkBtn className="w-[150px]" variant="outline" size="sm" to={RUTAS.administracion.rubros}>
                                Rubros
                            </LinkBtn>
                        </SiPuede>
                        
                        
                    </div>
                </div>
                
            </ContenedorDatos>
            
            
        </main>
    );
};

export default AdministracionHomePage;
