import { useEffect, useRef } from "react";

const CADA_MS = 30 * 1000;

/*
    Mientras haya una jornada en curso (activo), vuelve a pedir los datos cada
    30 segundos para que los ingresos se vean subir sin recargar la página.
    La función se guarda en una ref para usar siempre la última sin reiniciar
    el temporizador en cada render.
*/
export const useActualizarEnVivo = (activo: boolean, actualizar: () => void) => {
    const ultima = useRef(actualizar);
    useEffect(() => {
        ultima.current = actualizar;
    });
    useEffect(() => {
        if (!activo) return;
        const temporizador = window.setInterval(() => ultima.current(), CADA_MS);
        return () => window.clearInterval(temporizador);
    }, [activo]);
};
