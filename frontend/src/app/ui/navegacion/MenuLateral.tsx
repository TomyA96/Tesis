import { useEffect, useState } from "react";
import { Menu as IconoMenu } from "lucide-react";
import Sidebar from "./Sidebar";
import { cn } from "../../../lib/cn";
import escudo from "../../../assets/escudo.png";

/*
    La barra lateral según el ancho de la pantalla:

    - Desde 768 px (md): fija a la izquierda, como siempre.
    - En un celular: oculta, para que el contenido use todo el ancho. Queda
      una barra arriba con el botón ☰, que la hace entrar desde la izquierda
      sobre la página. Se cierra al elegir una pantalla, al tocar afuera o
      con Escape.

    Es una sola barra (Sidebar) para los dos casos: cambia solo dónde se pone.
*/
const MenuLateral = () => {
    const [abierto, setAbierto] = useState(false);
    const cerrar = () => setAbierto(false);

    useEffect(() => {
        if (!abierto) return;
        const alTocarTecla = (e: KeyboardEvent) => {
            if (e.key === "Escape") setAbierto(false);
        };
        window.addEventListener("keydown", alTocarTecla);
        return () => window.removeEventListener("keydown", alTocarTecla);
    }, [abierto]);

    return (
        <>
            {/* tema-fijo: oscura en los dos modos, como la barra lateral */}
            <header className="tema-fijo flex items-center justify-between gap-3 bg-gray-950 px-4 py-2.5 md:hidden">
                <div className="flex items-center gap-2.5">
                    <img src={escudo} alt="Escudo de El Arañado" className="h-10 w-auto" />
                    <div>
                        <p className="text-sm font-bold leading-tight text-white">El Arañado</p>
                        <p className="text-xs text-gray-400">Sistema de Eventos</p>
                    </div>
                </div>
                <button
                    type="button"
                    aria-label="Abrir menú"
                    aria-expanded={abierto}
                    onClick={() => setAbierto(true)}
                    className="cursor-pointer rounded-md border border-white/10 p-2 text-gray-300 hover:bg-white/5 hover:text-white"
                >
                    <IconoMenu className="h-6 w-6" />
                </button>
            </header>

            {/* El fondo oscurecido: tocarlo cierra el menú */}
            {abierto && <div aria-hidden="true" className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={cerrar} />}

            {/*
                invisible (solo en celular) además de corrida: cerrada, sus links
                no se pueden alcanzar con el teclado.
            */}
            <div
                className={cn(
                    "fixed inset-y-0 left-0 z-40 transition-[translate,visibility] duration-200 md:static md:translate-x-0",
                    abierto ? "translate-x-0" : "-translate-x-full max-md:invisible",
                )}
            >
                <Sidebar onElegir={cerrar} />
            </div>
        </>
    );
};

export default MenuLateral;
