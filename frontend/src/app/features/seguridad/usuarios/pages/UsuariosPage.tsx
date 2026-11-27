import Btn from "../../../../ui/componentes/Btn.tsx";
import GenericTable from "../../../../ui/componentes/GenericTable/GenericTable";
import FiltroUsuarios, { aplicarFiltrosUsuarios, filtrosUsuariosVacios, type FiltrosUsuarios } from "../components/FiltroUsuarios";
import CrearUsuarioModal from "../modals/CrearUsuarioModal.tsx";
import EditarUsuarioModal from "../modals/EditarUsuarioModal.tsx";
import EncabezadoPagina from "../../../../ui/componentes/EncabezadoPagina";
import { Shield } from "lucide-react";
import ConfirmarAccion from "../../../../ui/componentes/ConfirmarAccion";
import ContenedorDatos from "../../../../ui/componentes/ContenedorDatos";
import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { deleteUsuario, getUsuarios } from "../../../../services/usuariosService.ts";
import type { Usuario } from "../../../../services/usuariosService.ts";
import { columnasUsuario } from "../usuarios.columns.ts";
import { useAuth } from "../../../../context/AuthContext";
import { getPerfiles, type Perfil } from "../../../../services/perfilesService.ts";
import RequierePermiso from "../../../../ui/navegacion/RequierePermiso";

// ── TIPOS ────────────────────────────────────────────────────────────────────

type ModalUsuarios = "crearUsuario" | "editarUsuario" | "eliminarUsuario" | null;

// ── COMPONENTE PRINCIPAL ─────────────────────────────────────────────────────
const Usuarios = () => {
    // El usuario logueado no puede eliminarse a sí mismo (el backend también lo impide)
    const { user, puede } = useAuth();
    // Con ?crear=1 (el botón "Crear usuario" del panel de Seguridad) se abre directo el alta
    const [params] = useSearchParams();
    const [activarModal, setActivarModal] = useState<ModalUsuarios>(() =>
        params.get("crear") && puede("usuarios.crear") ? "crearUsuario" : null);
    // Sin perfiles.ver no se piden los perfiles: el servidor lo negaría y quedaría un error en pantalla
    const puedeVerPerfiles = puede("perfiles.ver");
    const [usuarios, setUsuarios] = useState<Usuario[]>([]);
    const [error, setError] = useState("");
    const [usuarioSeleccionado, setUsuarioSeleccionado] = useState<Usuario | null>(null);
    const [perfiles, setPerfiles] = useState<Perfil[]>([]);
    const [filtros, setFiltros] = useState<FiltrosUsuarios>(filtrosUsuariosVacios);


    useEffect(() => {
        getUsuarios()
            .then((response) => {
                setUsuarios(response);
            })
            .catch(() => {
                setError("No se pudieron cargar los usuarios.");
            });
    }, []);

    useEffect(() => {
        if (!puedeVerPerfiles) return;
        getPerfiles()
            .then((response) => {
                setPerfiles(response);
            })
            .catch(() => {
                setError("No se pudieron cargar los perfiles.");
            });
    }, [puedeVerPerfiles]);
    
    const usuariosFiltrados = useMemo(
        () => aplicarFiltrosUsuarios(usuarios, filtros),
        [usuarios, filtros]
    );

    /*
        Qué botones ve cada uno en cada fila, con las mismas reglas que el
        backend (que es el que decide de verdad):
        - Editar: hace falta usuarios.editar, y a un administrador solo lo edita otro administrador.
        - Eliminar: hace falta usuarios.eliminar, nadie se elimina a sí mismo, y a un
          administrador solo lo elimina otro administrador.
    */
    const esAdministrador = (u: Usuario) => u.perfiles.some((p) => p.perfil.esAdministrador);
    const soyAdministrador = usuarios.some((u) => u.id === user?.id && esAdministrador(u));
    const puedeEditar = (row: Usuario) => puede("usuarios.editar") && (soyAdministrador || !esAdministrador(row));
    const puedeEliminar = (row: Usuario) =>
        puede("usuarios.eliminar") && row.id !== user?.id && (soyAdministrador || !esAdministrador(row));
  
    
    return (
        <main className="flex flex-col gap-6 px-6 pb-8">
            <EncabezadoPagina
                icono={<Shield />}
                seccion="Seguridad"
                titulo="Usuarios"
                acciones={puede("usuarios.crear") ? (
                    <Btn onClick={() => setActivarModal("crearUsuario")}>
                        + Crear Usuario
                    </Btn>
                ) : undefined}
            />

            {/* ── CONTENIDO PRINCIPAL ───────────────────────────────────────── */}
            <ContenedorDatos>

                {error && (
                    <p className="px-6 pt-4 text-sm text-red-600">{error}</p>
                )}

                {/* Filtros */}
                <div className="px-6 pt-4">
                    <FiltroUsuarios
                        filtros={filtros}
                        onChange={setFiltros}
                        perfiles={perfiles}
                    />
                </div>

                {/* Tabla */}
                <GenericTable<Usuario>
                    columns={columnasUsuario}
                    data={usuariosFiltrados}
                    // Sin permiso para editar ni eliminar no hay columna de acciones
                    actions={!puede("usuarios.editar") && !puede("usuarios.eliminar") ? undefined : (row) => (
                        // flex + gap reemplaza el mr-2 hardcodeado
                        <div className="grid grid-cols-2 gap-2">
                            {puedeEditar(row) && <Btn
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                    setUsuarioSeleccionado(row);
                                    setActivarModal("editarUsuario");
                                }}
                            >
                                Editar
                            </Btn>}
                            {puedeEliminar(row) && <Btn
                                size="sm"
                                variant="danger"
                                onClick={() => {
                                    setUsuarioSeleccionado(row);
                                    setActivarModal("eliminarUsuario");
                                }}
                            >
                                Eliminar
                            </Btn>}
                        </div>
                    )}
                />
            </ContenedorDatos>


            {/* ── MODALES ──────────────────────────────────────────────────────── */}
            
            <CrearUsuarioModal
                isOpen={activarModal === "crearUsuario"}
                closeModal={() => setActivarModal(null)}
                perfiles={perfiles}
                onCreated={() => {
                    getUsuarios().then(setUsuarios);
                    setActivarModal(null);
                }}
            />
            <EditarUsuarioModal
                isOpen={activarModal === "editarUsuario"}
                closeModal={() => setActivarModal(null)}
                usuario={usuarioSeleccionado}
                perfiles={perfiles}
                onUpdated={() => {
                    getUsuarios().then(setUsuarios);
                    setActivarModal(null);
                }}
            />
            <ConfirmarAccion
                isOpen={activarModal === "eliminarUsuario"}
                title="Eliminar usuario"
                mensaje="Desea confirmar la eliminación del usuario"
                entidad={usuarioSeleccionado?.usuario || ""}
                onConfirmar={async () => {
                    if (!usuarioSeleccionado) return;
                    await deleteUsuario(usuarioSeleccionado.id);
                    getUsuarios().then(setUsuarios);
                    setActivarModal(null);
}}
                onCancelar={() => setActivarModal(null)}
            />
        </main>
    );
};

const UsuariosPage = () => (
    <RequierePermiso permiso="usuarios.ver">
        <Usuarios />
    </RequierePermiso>
);

export default UsuariosPage;
                                
