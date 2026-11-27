import type { ReactNode } from "react";
import { useAuth } from "../../context/AuthContext";

type SiPuedeProps = {
    // Un permiso, o varios que se necesitan todos juntos
    permiso: string | string[];
    children: ReactNode;
};

/*
    Muestra un botón (o una parte de la pantalla) solo si el usuario tiene el
    permiso; si no, no muestra nada. Para una pantalla entera está
    RequierePermiso, que muestra un aviso.

    Solo ordena lo que se ve: el backend es el que valida cada acción.
*/
const SiPuede = ({ permiso, children }: SiPuedeProps) => {
    const { puede } = useAuth();
    const pedidos = Array.isArray(permiso) ? permiso : [permiso];
    return pedidos.every((pedido) => puede(pedido)) ? <>{children}</> : null;
};

export default SiPuede;
