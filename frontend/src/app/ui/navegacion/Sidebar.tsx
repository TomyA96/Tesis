import Menu from "./Menu";  
import InfoUser  from "../componentes/InfoUser";
import Btn from "../componentes/Btn";
import BotonTema from "../componentes/BotonTema";
import { RUTAS } from "../../constantes/Rutas";
import { cn } from "../../../lib/cn";
import { useAuth } from "../../context/AuthContext";
import { useSecciones } from "./useSecciones";
// Importamos íconos de lucide-react 
//npm install lucide-react
import {
    Shield,
    CalendarDays,
    PencilLine ,
    BarChart2,
    Wrench,
    Home,
    LogOut
} from "lucide-react";

import { NavLink, useLocation } from "react-router-dom";
import escudo from "../../../assets/escudo.png";

type SidebarSeccion = "seguridad" | "eventos" | "administración" | "informes" | "operaciones" | null;

/*
    A qué sección pertenece la página que se está viendo. La URL es la que
    decide qué sección se pinta y se abre: así queda bien también al
    recargar, o al llegar desde un link de otra pantalla. Algunas páginas
    viven bajo /admin/eventos/:id pero son de otro módulo (el informe y la
    administración de un evento), por eso se miran antes que Eventos.
*/
const seccionDe = (ruta: string): SidebarSeccion => {
    if (ruta.startsWith("/admin/seguridad")) return "seguridad";
    if (ruta.startsWith("/admin/informes") || /^\/admin\/eventos\/[^/]+\/informes/.test(ruta)) return "informes";
    if (ruta.startsWith("/admin/administracion") || /^\/admin\/eventos\/[^/]+\/administracion/.test(ruta)) return "administración";
    if (ruta.startsWith("/admin/operaciones")) return "operaciones";
    if (ruta.startsWith("/admin/eventos")) return "eventos";
    return null;
};

type SidebarProps = {
    // Se eligió una pantalla: en el celular sirve para cerrar el menú (ver MenuLateral)
    onElegir?: () => void;
};

const Sidebar = ({ onElegir }: SidebarProps) => {
    // Solo una sección abierta a la vez: la de la página actual. Volver a tocarla lleva a su inicio sin cerrarla.
    const seccionActual = seccionDe(useLocation().pathname);

    const { logout, user } = useAuth();
    // Solo las secciones y pantallas que el usuario puede ver (ver useSecciones)
    const secciones = useSecciones();

    return (
    <aside className="tema-fijo bg-gray-950
            w-64
            h-full
            flex flex-col
            border-r border-white/5 ">
        <header>
            <div className="flex items-center gap-2.5 px-4 pt-3">
                    {/* El mismo escudo que usa el sitio público */}
                    <img src={escudo} alt="Escudo de El Arañado" className="h-12 w-auto" />
                    <div>
                        <h1 className="text-white text-sm font-bold leading-tight">El Arañado</h1>
                        {/* Subtítulo — le da contexto al sistema */}
                        <p className="text-gray-500 text-xs">Sistema de Eventos</p>
                    </div>
                </div>
        </header>
        {/* ── NAVEGACIÓN ───────────────────────────────────────────────── */}
        <nav className="flex-1 overflow-y-auto py-3 px-2">
            
            <ul className="space-y-0.5">
                <li>
                    {/* end: solo está activo en /admin exacto, no en todas las páginas que empiezan con /admin */}
                    <NavLink
                        end
                        to={RUTAS.admin.inicio}
                        onClick={onElegir}
                        className={({ isActive }) => cn("w-full flex items-center gap-3 px-4 py-2.5 rounded-md",
                            "text-sm font-semibold transition-colors duration-150 cursor-pointer",
                            isActive ? "bg-white/[0.06] text-white" : "text-gray-400 hover:bg-white/5 hover:text-gray-200")}
                    >
                        {({ isActive }) => (
                            <>
                                <Home className={cn("w-4 h-4 transition-opacity", isActive ? "opacity-100" : "opacity-70")} />
                                Inicio
                            </>
                        )}
                    </NavLink>
                </li>
                {/* ── SECCIONES ─────────────────────────────────────────── */}
                    {secciones.seguridad.inicio && <Menu
                        onElegir={onElegir}
                        area="Seguridad"
                        icono={<Shield className="w-4 h-4" />}
                        activa={seccionActual === "seguridad"}
                        href={secciones.seguridad.inicio}
                        opciones={secciones.seguridad.opciones}
                    />}
                    {secciones.eventos.inicio && <Menu
                        onElegir={onElegir}
                        area="Eventos"
                        icono={<CalendarDays className="w-4 h-4" />}
                        activa={seccionActual === "eventos"}
                        href={secciones.eventos.inicio}
                        opciones={secciones.eventos.opciones}
                    />}
                    {secciones.administracion.inicio && <Menu
                        onElegir={onElegir}
                        area="Administración"
                        icono={<PencilLine className="w-4 h-4" />}
                        activa={seccionActual === "administración"}
                        href={secciones.administracion.inicio}
                        opciones={secciones.administracion.opciones}
                    />}
                    {/*
                        Informes y Operaciones tienen una sola pantalla de inicio: van
                        sin submenú (una opción que repite el botón de arriba confunde).
                        Cuando sumen otra pantalla, se le pasan opciones y el submenú aparece.
                    */}
                    {secciones.informes.inicio && <Menu
                        onElegir={onElegir}
                        area="Informes"
                        icono={<BarChart2 className="w-4 h-4" />}
                        activa={seccionActual === "informes"}
                        href={secciones.informes.inicio}
                        opciones={secciones.informes.opciones}
                    />}
                    {secciones.operaciones.inicio && <Menu
                        onElegir={onElegir}
                        area="Operaciones"
                        icono={<Wrench className="w-4 h-4" />}
                        activa={seccionActual === "operaciones"}
                        href={secciones.operaciones.inicio}
                        opciones={secciones.operaciones.opciones}
                    />}
            </ul>
        </nav>
        <div className="border-t border-white/5 p-4 space-y-3">
                {/* Debajo del nombre, el usuario con el que entró (antes decía "Administrador" para todos) */}
                <InfoUser username={user?.nombre ?? ""} perfil={user?.usuario ?? ""} />
                <BotonTema className="w-full border border-white/10 text-gray-400 hover:bg-white/5 hover:text-gray-200" />
                <Btn
                    variant="danger"
                    size="sm"
                    className="w-full flex items-center justify-center gap-2"
                    onClick={() => { logout(); }}
                >
                    <LogOut className="w-4 h-4" />
                    Cerrar Sesión
                </Btn>
            </div>
    </aside>
    );
}

export default Sidebar;
