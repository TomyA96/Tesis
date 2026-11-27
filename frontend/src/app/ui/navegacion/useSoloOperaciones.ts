import { useAuth } from "../../context/AuthContext";
import { moduloDePermiso } from "../../features/seguridad/perfiles/utils/modulosPermisos";

/*
    ¿Todo lo que puede hacer este usuario es de Operaciones? (accesos, venta
    en puerta y buffet: los mismos que la pantalla de perfiles agrupa bajo
    "Operaciones"). Entonces ve la pantalla de Operaciones sin la barra
    lateral. Con un solo permiso de otro módulo ve el sistema completo.

    Se decide por los permisos (la suma de todos sus perfiles), no por el
    nombre de un perfil.
*/
export const useSoloOperaciones = () => {
    const { permisos } = useAuth();
    return !!permisos?.length && permisos.every((permiso) => moduloDePermiso(permiso) === "Operaciones");
};
