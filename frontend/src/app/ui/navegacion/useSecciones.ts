import { RUTAS } from "../../constantes/Rutas";
import { useAuth } from "../../context/AuthContext";
import { ACCIONES_OPERACION } from "../../features/operaciones/operaciones.config";
import { PERMISOS_DEL_INICIO } from "../../features/administracion/administracion.config";

export type SeccionDelMenu = {
    // A dónde lleva la sección. undefined: no puede ver nada de ella y no se muestra
    inicio: string | undefined;
    // Las pantallas del submenú para las que tiene permiso
    opciones: { label: string; href: string }[];
};

/*
    Qué secciones del sistema puede ver el usuario. La usan el menú lateral y
    las tarjetas del Inicio, para que muestren lo mismo. Los permisos de cada
    pantalla son los mismos que pide AppRoutes.

    Cada sección lleva a su pantalla principal si tiene permiso para verla; si
    no, a la primera opción permitida. Mientras los permisos todavía no
    llegaron no se muestra ninguna.
*/
export const useSecciones = () => {
    const { puede } = useAuth();

    const armar = (
        principal: string,
        vePrincipal: boolean,
        opciones: { label: string; href: string; permitida: boolean }[],
    ): SeccionDelMenu => {
        const permitidas = opciones.filter((o) => o.permitida).map(({ label, href }) => ({ label, href }));
        return { inicio: vePrincipal ? principal : permitidas[0]?.href, opciones: permitidas };
    };

    return {
        seguridad: armar(RUTAS.seguridad.inicio, puede("auditorias.ver"), [
            { label: "Usuarios", href: RUTAS.seguridad.usuarios, permitida: puede("usuarios.ver") },
            { label: "Perfiles", href: RUTAS.seguridad.perfiles, permitida: puede("perfiles.ver") },
            { label: "Auditorias", href: RUTAS.seguridad.auditorias, permitida: puede("auditorias.ver") },
        ]),
        eventos: armar(RUTAS.eventos.inicio, puede("eventos.ver"), [
            { label: "Crear Evento", href: RUTAS.eventos.crear, permitida: puede("eventos.ver") && puede("eventos.crear") },
            { label: "Puntos de venta", href: RUTAS.eventos.puntosVenta, permitida: puede("puntosVenta.ver") },
        ]),
        // La pantalla principal son los eventos, para registrar o administrar (ver administracion.config)
        administracion: armar(
            RUTAS.administracion.inicio,
            puede("eventos.ver") && PERMISOS_DEL_INICIO.some(puede),
            [
                { label: "Productos", href: RUTAS.administracion.productos, permitida: puede("productos.ver") },
                { label: "Proveedores", href: RUTAS.administracion.proveedores, permitida: puede("proveedores.ver") },
                { label: "Fuentes de ingreso", href: RUTAS.administracion.fuentesIngreso, permitida: puede("fuentes.ver") },
                { label: "Rubros", href: RUTAS.administracion.rubros, permitida: puede("rubros.ver") },
            ],
        ),
        informes: armar(RUTAS.informes.inicio, puede("informes.ver"), []),
        operaciones: armar(RUTAS.operaciones.inicio, ACCIONES_OPERACION.some((accion) => puede(accion.permiso)), []),
    };
};
