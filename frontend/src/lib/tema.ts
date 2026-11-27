import { useLayoutEffect, useSyncExternalStore } from "react";

/*
    Modo claro / oscuro. La elección se recuerda en este navegador
    (localStorage); la primera vez se arranca en claro. Los colores de cada
    modo están en index.css.
*/
const CLAVE = "tema";

// Si el navegador no deja usar localStorage (ventana privada, datos bloqueados) el botón funciona igual, sin recordar
const leerGuardado = () => {
    try {
        return localStorage.getItem(CLAVE) === "oscuro";
    } catch {
        return false;
    }
};

let oscuro = leerGuardado();
const suscriptores = new Set<() => void>();

const suscribir = (avisar: () => void) => {
    suscriptores.add(avisar);
    return () => { suscriptores.delete(avisar); };
};

const alternar = () => {
    oscuro = !oscuro;
    try {
        localStorage.setItem(CLAVE, oscuro ? "oscuro" : "claro");
    } catch {
        // Sin dónde guardarlo: vale hasta recargar la página
    }
    suscriptores.forEach((avisar) => avisar());
};

export const useTema = () => ({ oscuro: useSyncExternalStore(suscribir, () => oscuro), alternar });

/*
    Lo usan las pantallas que tienen modo oscuro (el panel y el login). La
    clase va en <html> para que alcance también al fondo y a los controles del
    navegador, y se quita al salir: el sitio público queda siempre en claro.
*/
export const useAplicarTema = () => {
    const { oscuro } = useTema();
    useLayoutEffect(() => {
        document.documentElement.classList.toggle("dark", oscuro);
        return () => document.documentElement.classList.remove("dark");
    }, [oscuro]);
};
