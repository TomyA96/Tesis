import { useRef, useState, type FormEvent } from "react";
import { cn } from "../../../lib/cn";

type FormProps = React.ComponentProps<"form"> & {
    children: React.ReactNode;
}

/*
    Formulario con candado contra el doble envío.

    Si onSubmit es async (devuelve una promesa), mientras esa promesa no
    termina se ignoran los envíos siguientes: un doble clic en "Guardar" no
    crea dos veces lo mismo.

    ¿Por qué useRef y no solo un estado (useState)? El estado recién cambia en
    el próximo render: dos clics muy seguidos llegan los dos antes de ese
    render y los dos ven "no se está enviando". La ref cambia en el acto.
    El estado se usa además para lo visual: deshabilita los campos y botones
    (con un fieldset) mientras se envía.

    Esto cubre el doble clic en una misma pantalla. Dos pestañas o dos
    usuarios a la vez los frena el backend (ver utils/bloqueo.ts).
*/
const Formulario = ({ children, className, onSubmit, ...props }: FormProps) => {
    const enviando = useRef(false);
    const [ocupado, setOcupado] = useState(false);

    const manejarEnvio = (e: FormEvent<HTMLFormElement>) => {
        if (enviando.current) {
            e.preventDefault();
            return;
        }
        // onSubmit está tipado como "no devuelve nada", pero los formularios usan funciones async
        const resultado = onSubmit?.(e) as unknown;
        if (resultado instanceof Promise) {
            enviando.current = true;
            setOcupado(true);
            resultado.finally(() => {
                enviando.current = false;
                setOcupado(false);
            });
        }
    };

    return (
        <form className={cn("flex flex-col gap-3", className)} onSubmit={manejarEnvio} aria-busy={ocupado} {...props}>
            {/* display: contents → el fieldset no cambia el diseño; solo deshabilita lo de adentro mientras se envía */}
            <fieldset disabled={ocupado} className="contents">
                {children}
            </fieldset>
        </form>
    );
};

export default Formulario;
