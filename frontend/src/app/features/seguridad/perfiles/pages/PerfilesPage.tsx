import Btn from "../../../../ui/componentes/Btn";
import EncabezadoPagina from "../../../../ui/componentes/EncabezadoPagina";
import { Shield } from "lucide-react";
import GenericTable from "../../../../ui/componentes/GenericTable/GenericTable";
import FiltroPerfiles, { aplicarFiltrosPerfiles, filtrosPerfilesVacios, type FiltrosPerfiles } from "../components/FiltroPerfiles";
import CrearPerfilModal from "../modals/CrearPerfilModal";
import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import EditarPerfilModal from "../modals/EditarPerfilModal";
import ContenedorDatos from "../../../../ui/componentes/ContenedorDatos";
import { columnasPerfiles } from "../perfiles.column";
import type { Perfil } from "../../../../services/perfilesService";
import { deletePerfil, getPerfiles } from "../../../../services/perfilesService";
import type { Permiso  } from "../../../../services/permisosService";
import { getPermisos } from "../../../../services/permisosService";
import { arrayPermisos} from "../../../../services/permisoPerfilService";
import ConfirmarAccion from "../../../../ui/componentes/ConfirmarAccion";
import RequierePermiso from "../../../../ui/navegacion/RequierePermiso";
import { useAuth } from "../../../../context/AuthContext";


type ModalPerfiles = "crearPerfil" | "editarPerfil" | "eliminarPerfil" |  null;

const Perfiles = () => {
    // Qué botones se muestran (el backend es el que valida de verdad)
    const { puede } = useAuth();
    const puedeEditar = puede("perfiles.editar");
    const puedeEliminar = puede("perfiles.eliminar");

    const [perfiles, setPerfiles] = useState<Perfil[]>([]);
    const [permisos, setPermisos] = useState<Permiso[]>([]);
    const [perfilSeleccionado, setPerfilSeleccionado] = useState<Perfil | null>(null)
    const [permisosPerfil, setPermisosPerfil] = useState<number[]>([]);

    const [error, setError] = useState("");
    const [filtros, setFiltros] = useState<FiltrosPerfiles>(filtrosPerfilesVacios);
    const perfilesFiltrados = useMemo(() => aplicarFiltrosPerfiles(perfiles, filtros), [perfiles, filtros]);

    useEffect(() => {
        getPerfiles()
            .then((response) => {
                setPerfiles(response);
            })
            .catch(() => {
                setError("No se pudieron cargar los perfiles");
            });
    }, []);

    useEffect(() => {
        getPermisos()
            .then((response) => setPermisos(response))
            .catch(() => setError("No se pudieron cargar los permisos"));
    }, []);


    // Con ?crear=1 (el botón "Crear perfil" del panel de Seguridad) se abre directo el alta
    const [params] = useSearchParams();
    const [activarModal, setActivarModal] = useState<ModalPerfiles>(() =>
        params.get("crear") && puede("perfiles.crear") ? "crearPerfil" : null);
    
    return (
        <main className="flex flex-col gap-6 px-6 pb-8">
            <EncabezadoPagina
                icono={<Shield />}
                seccion="Seguridad"
                titulo="Perfiles"
                acciones={puede("perfiles.crear") ? (
                    <Btn onClick={() => setActivarModal("crearPerfil")}>
                        + Crear perfil
                    </Btn>
                ) : undefined}
            />

            <ContenedorDatos>

                {error && (
                    <p className="px-6 pt-4 text-sm text-red-600">{error}</p>
                )}

                <div className="px-6 pt-4">
                  <FiltroPerfiles filtros={filtros} onChange={setFiltros} />
                </div>   
                
                <GenericTable<Perfil>
                    columns={columnasPerfiles}
                    data={perfilesFiltrados}
                    
                    // Sin permiso para editar ni eliminar no hay columna de acciones
                    actions={!puedeEditar && !puedeEliminar ? undefined : (row) => row.esAdministrador ? (
                        // Perfil del sistema: siempre tiene todos los permisos, no se toca
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600" title="Tiene todos los permisos del sistema">
                            Perfil del sistema
                        </span>
                    ) : (
                        <div>
                            {puedeEditar && <Btn size="sm" className="mr-2 min-w-20" 
                              onClick={() => {
                                arrayPermisos(row.id)
                                    .then((idsPermisos) => {
                                        setPermisosPerfil(idsPermisos);
                                        setPerfilSeleccionado(row);
                                        setActivarModal("editarPerfil");
                                    })
                                    .catch(() => setError("No se pudieron cargar los permisos del perfil"));
                            }}>
                                Editar
                            </Btn>}
                            {puedeEliminar && <Btn size="sm" className="min-w-20" variant="danger"
                              onClick={() => {
                                setPerfilSeleccionado(row)
                                setActivarModal("eliminarPerfil")
                              }}
                            >
                                Eliminar
                            </Btn>}
                        </div>
                    )}
                />

            </ContenedorDatos>

            <CrearPerfilModal 
              isOpen={activarModal === "crearPerfil"} 
              closeModal={() => setActivarModal(null)} 
              permisos={permisos} 
              onCreated={()=>{
                getPerfiles().then(setPerfiles)
                setActivarModal(null)
              }}
            />
            <EditarPerfilModal 
              isOpen={activarModal === "editarPerfil"} 
              closeModal={() => setActivarModal(null)} 
              perfil={perfilSeleccionado}
              permisos={permisos}
              permisosPerfil={permisosPerfil}
              onUpdated={()=>{
                getPerfiles().then(setPerfiles)
                setActivarModal(null)
              }}
            />

            <ConfirmarAccion
              isOpen={activarModal === "eliminarPerfil"}
              title="Eliminar Perfil"
              mensaje="Desea eliminar el perfil"
              entidad={perfilSeleccionado?.nombre || ""}
              onCancelar={() => setActivarModal(null)}
              onConfirmar={async () => {
                if (!perfilSeleccionado) return;
                await deletePerfil(perfilSeleccionado.id);
                getPerfiles().then(setPerfiles);
                setActivarModal(null);
              }}
            />
        </main>
    );
};

const PerfilesPage = () => (
    <RequierePermiso permiso="perfiles.ver">
        <Perfiles />
    </RequierePermiso>
);

export default PerfilesPage;
