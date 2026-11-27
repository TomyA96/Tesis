import Sidebar from "../ui/navegacion/Sidebar"
import BarraOperaciones from "../ui/navegacion/BarraOperaciones";
import { useSoloOperaciones } from "../ui/navegacion/useSoloOperaciones";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { RUTAS } from "../constantes/Rutas";
import { useAplicarTema } from "../../lib/tema";

    
const DashboardLayout = () => {
    useAplicarTema();
    const { permisos } = useAuth();
    const soloOperaciones = useSoloOperaciones();
    const { pathname } = useLocation();

    // Hasta que llegan los permisos no se sabe qué vista corresponde: así no aparece la barra lateral para sacarla después
    if (permisos === null) {
        return <p className="p-8 text-sm text-gray-500">Cargando…</p>;
    }

    // Quien solo tiene permisos de Operaciones: sin barra lateral, y cualquier otra dirección lo lleva a Operaciones
    if (soloOperaciones) {
        if (!pathname.startsWith(RUTAS.operaciones.inicio)) {
            return <Navigate to={RUTAS.operaciones.inicio} replace />;
        }
        return (
            <div className="flex h-screen flex-col">
                <BarraOperaciones />
                <main className="flex-1 p-4 bg-[#E8E8E8] dark:bg-[#0b1120] overflow-y-auto">
                    <Outlet />
                </main>
            </div>
        );
    }

    return (
        <div className="flex h-screen">
            {/* Barra lateral de navegación */}
            <Sidebar />
            {/* Contenido principal */}
            <main className="flex-1 p-4 bg-[#E8E8E8] dark:bg-[#0b1120] overflow-y-auto">
                <Outlet />
            </main>
        </div>
    );
}
export default DashboardLayout;