import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Shield } from "lucide-react";
import GenericTable from "../../../../ui/componentes/GenericTable/GenericTable";
import EncabezadoPagina from "../../../../ui/componentes/EncabezadoPagina";
import ContenedorDatos from "../../../../ui/componentes/ContenedorDatos";
import Paginacion from "../../../../ui/componentes/Paginacion";
import RequierePermiso from "../../../../ui/navegacion/RequierePermiso";
import FiltroAuditorias from "../components/FiltroAuditorias";
import { columnasAuditoria } from "../components/columnasAuditoria";
import {
    getAuditorias,
    getOpcionesAuditoria,
    type FiltrosAuditoria,
    type OpcionesAuditoria,
    type RegistroAuditoria,
} from "../../../../services/auditoriasService";
import type { Pagina } from "../../../../services/ventasService";

/*
    El registro de lo que se hizo en el sistema: quién, qué, cuándo y el
    detalle, lo más nuevo primero. Solo se consulta. Entra con ?usuario=
    cuando se viene desde "Ver actividad" del panel de Seguridad, y con
    ?resultado=fracaso desde las alertas.
*/
const Auditorias = () => {
    const [params] = useSearchParams();
    const [opciones, setOpciones] = useState<OpcionesAuditoria | null>(null);
    const [filtros, setFiltros] = useState<FiltrosAuditoria>({
        idUsuario: Number(params.get("usuario")) || undefined,
        exito: params.get("resultado") === "fracaso" ? "no" : undefined,
    });
    const [texto, setTexto] = useState("");
    const [datos, setDatos] = useState<Pagina<RegistroAuditoria> | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        getOpcionesAuditoria()
            .then(setOpciones)
            .catch((err) => setError(err instanceof Error ? err.message : "No se pudieron cargar los filtros"));
    }, []);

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
        getAuditorias(filtros)
            .then((respuesta) => {
                if (!vigente) return;
                setDatos(respuesta);
                setError("");
            })
            .catch((err) => vigente && setError(err instanceof Error ? err.message : "No se pudo cargar la auditoría"))
            .finally(() => vigente && setCargando(false));
        return () => {
            vigente = false;
        };
    }, [filtros]);

    // Cualquier filtro nuevo vuelve a la primera página
    const cambiar = (cambio: Partial<FiltrosAuditoria>) => {
        setCargando(true);
        setFiltros((f) => ({ ...f, ...cambio, pagina: 1 }));
    };
    const limpiar = () => {
        setTexto("");
        cambiar({ idUsuario: undefined, modulo: undefined, exito: undefined, desde: undefined, hasta: undefined, buscar: undefined });
    };

    return (
        <main className="flex flex-col gap-6 px-6 pb-8">
            <EncabezadoPagina
                icono={<Shield />}
                seccion="Seguridad"
                titulo="Auditorías"
                detalle="Quién hizo qué y cuándo: los cambios importantes, los inicios de sesión y los intentos fallidos"
            />

            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

            <ContenedorDatos>
                {opciones && (
                    <div className="mt-4 px-6">
                        <FiltroAuditorias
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
                        <strong className="text-gray-900">{datos.total}</strong> {datos.total === 1 ? "registro" : "registros"}
                        {cargando && <span className="ml-2 text-gray-400">Actualizando…</span>}
                    </p>
                )}

                {!datos && cargando ? (
                    <p className="px-6 py-10 text-center text-sm text-gray-500">Cargando…</p>
                ) : (
                    <GenericTable<RegistroAuditoria> columns={columnasAuditoria} data={datos?.items ?? []} />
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

const AuditoriasPage = () => (
    <RequierePermiso permiso="auditorias.ver">
        <Auditorias />
    </RequierePermiso>
);

export default AuditoriasPage;
