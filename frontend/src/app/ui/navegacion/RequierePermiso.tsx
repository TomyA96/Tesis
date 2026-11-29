import type { ReactNode } from "react";
import { useAuth } from "../../context/AuthContext";
import ContenedorDatos from "../componentes/ContenedorDatos";
import LinkBtn from "../componentes/LinkBtn";
import { RUTAS } from "../../constantes/Rutas";

type RequierePermisoProps = {
    // Un permiso, o varios que se necesitan todos juntos
    permiso?: string | string[];
    // Al menos uno de estos (además de los de arriba, si los hay)
    alguno?: string[];
    children: ReactNode;
};

/*
    Deja pasar solo a quien tiene el permiso; a los demás les muestra un aviso
    en lugar de la pantalla. Esto controla lo que se ve: el backend es el que
    tiene que validar cada acción de verdad.
*/
const RequierePermiso = ({ permiso, alguno, children }: RequierePermisoProps) => {
    const { permisos, puede } = useAuth();

    // Los permisos se piden al backend después de abrir la página: hasta que llegan no se puede decidir
    if (permisos === null) {
        return <p className="px-6 text-sm text-gray-500">Cargando…</p>;
    }

    const todos = [permiso ?? []].flat();
    const permitido = todos.every((p) => puede(p)) && (!alguno || alguno.some((p) => puede(p)));

    if (!permitido) {
        return (
            <ContenedorDatos className="mx-6 w-auto flex flex-col items-center gap-4 p-10 text-center">
                <h2 className="text-lg font-semibold text-gray-800">No tenés permiso para acceder a esta pantalla</h2>
                <p className="text-sm text-gray-500">Si lo necesitás para trabajar, pedíselo al administrador.</p>
                <LinkBtn variant="outline" to={RUTAS.admin.inicio}>
                    Volver al inicio
                </LinkBtn>
            </ContenedorDatos>
        );
    }

    return <>{children}</>;
};

export default RequierePermiso;
