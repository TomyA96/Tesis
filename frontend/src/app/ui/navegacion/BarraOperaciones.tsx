import { Link } from "react-router-dom";
import { LogOut } from "lucide-react";
import Btn from "../componentes/Btn";
import BotonTema from "../componentes/BotonTema";
import { RUTAS } from "../../constantes/Rutas";
import { useAuth } from "../../context/AuthContext";
import escudo from "../../../assets/escudo.png";

/*
    La barra superior de quien solo opera (ver useSoloOperaciones), en lugar
    de la barra lateral: pensada para usar también desde un celular en la
    puerta. Tiene lo que no puede faltar: volver a las jornadas, saber con qué
    usuario se está, cambiar el modo claro/oscuro y cerrar la sesión.
*/
const BarraOperaciones = () => {
    const { user, logout } = useAuth();

    return (
        // tema-fijo: la barra es oscura en los dos modos, como la lateral
        <header className="tema-fijo flex items-center justify-between gap-3 bg-gray-950 px-4 py-2.5">
            <Link to={RUTAS.operaciones.inicio} className="flex min-w-0 items-center gap-2.5">
                <img src={escudo} alt="Escudo de El Arañado" className="h-10 w-auto" />
                <div className="min-w-0">
                    <h1 className="truncate text-sm font-bold leading-tight text-white">El Arañado</h1>
                    <p className="text-xs text-gray-400">Operaciones</p>
                </div>
            </Link>

            <div className="flex items-center gap-2 sm:gap-3">
                <div className="hidden text-right sm:block">
                    <p className="text-sm font-medium leading-tight text-white">{user?.nombre}</p>
                    <p className="text-xs text-gray-400">{user?.usuario}</p>
                </div>
                <BotonTema soloIcono className="border border-white/10 text-gray-400 hover:bg-white/5 hover:text-gray-200" />
                <Btn variant="danger" size="sm" className="flex items-center gap-2" onClick={() => logout()}>
                    <LogOut className="h-4 w-4" />
                    Cerrar Sesión
                </Btn>
            </div>
        </header>
    );
};

export default BarraOperaciones;
