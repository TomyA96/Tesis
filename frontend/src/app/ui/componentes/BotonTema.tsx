import { Moon, Sun } from "lucide-react";
import { cn } from "../../../lib/cn";
import { useTema } from "../../../lib/tema";

type BotonTemaProps = {
    // Solo el ícono (login); sin esto lleva también el texto (barra lateral)
    soloIcono?: boolean;
    className?: string;
};

// Muestra a qué modo se pasa: luna estando en claro, sol estando en oscuro
const BotonTema = ({ soloIcono = false, className }: BotonTemaProps) => {
    const { oscuro, alternar } = useTema();
    const texto = oscuro ? "Modo claro" : "Modo oscuro";
    const Icono = oscuro ? Sun : Moon;

    return (
        <button
            type="button"
            onClick={alternar}
            aria-label={texto}
            title={soloIcono ? texto : undefined}
            className={cn(
                "inline-flex items-center justify-center gap-2 rounded-lg text-xs font-medium cursor-pointer transition-colors",
                "focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500",
                soloIcono ? "p-2" : "px-3 py-1.5",
                className,
            )}
        >
            <Icono className="w-4 h-4" />
            {!soloIcono && texto}
        </button>
    );
};

export default BotonTema;
