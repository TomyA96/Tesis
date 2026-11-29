import { useState, type FormEvent } from "react";
import Formulario from "../../../ui/componentes/Formulario";
import Btn from "../../../ui/componentes/Btn";
import SelectorProductos from "../componentes/SelectorProductos";
import {
    agregarProductosAEventos,
    type Producto,
    type ResultadoAgregarProductos,
} from "../../../services/productosService";
import type { Evento } from "../../../services/eventosService";
import { fechaArgentina } from "../../../utils/zonaHoraria";

type AgregarProductosAEventosFormProps = {
    // Solo los activos: son los únicos que admiten cambios en su lista
    eventos: Evento[];
    // Catálogo completo; se ofrecen los disponibles
    productos: Producto[];
    onCancel: () => void;
    onSaved: (resultado: ResultadoAgregarProductos) => void;
};

const AgregarProductosAEventosForm = ({ eventos, productos, onCancel, onSaved }: AgregarProductosAEventosFormProps) => {
    // Los productos arrancan sin marcar (se eligen a conciencia) y los eventos marcados, como en el lote de entradas
    const [elegidosProductos, setElegidosProductos] = useState<number[]>([]);
    // Se guardan los DESTILDADOS: un evento que termina de cargar entra marcado sin tocar nada
    const [excluidos, setExcluidos] = useState<number[]>([]);
    const [error, setError] = useState("");

    const disponibles = productos.filter((producto) => producto.estado === "Disponible");
    const elegidosEventos = eventos.filter((evento) => !excluidos.includes(evento.id));

    const alternarEvento = (idEvento: number) => {
        setExcluidos((prev) => (prev.includes(idEvento) ? prev.filter((id) => id !== idEvento) : [...prev, idEvento]));
        setError("");
    };

    const elegirTodos = (todos: boolean) => {
        setExcluidos(todos ? [] : eventos.map((evento) => evento.id));
        setError("");
    };

    const onSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setError("");

        if (elegidosProductos.length === 0) {
            setError("Elegí al menos un producto");
            return;
        }
        if (elegidosEventos.length === 0) {
            setError("Elegí al menos un evento");
            return;
        }

        try {
            onSaved(await agregarProductosAEventos(elegidosEventos.map((evento) => evento.id), elegidosProductos));
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudieron agregar los productos");
        }
    };

    if (disponibles.length === 0 || eventos.length === 0) {
        return (
            <div className="w-[40rem] max-w-[calc(100vw-4rem)] px-6 py-10 text-center">
                <p className="text-base font-semibold text-red-600">
                    {eventos.length === 0 ? "No hay eventos activos" : "No hay productos disponibles para asignar"}
                </p>
                <p className="mt-1 text-sm text-gray-500">
                    {eventos.length === 0
                        ? "Los productos se asignan a eventos publicados que todavía no finalizaron."
                        : "Cargá productos desde Administración → Productos."}
                </p>
                <Btn variant="cancel" type="button" className="mt-6" onClick={onCancel}>
                    Cerrar
                </Btn>
            </div>
        );
    }

    return (
        <Formulario className="w-[60rem] max-w-[calc(100vw-4rem)] gap-5" onSubmit={onSubmit}>
            <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
                {/* ── Qué productos ──────────────────────────────────────── */}
                <fieldset className="flex min-w-0 flex-col gap-2">
                    <legend className="mb-1 flex w-full items-center justify-between text-sm font-medium text-gray-700">
                        <span>Productos</span>
                        <span className="text-xs font-normal text-gray-500">{elegidosProductos.length} seleccionados</span>
                    </legend>
                    <SelectorProductos
                        productos={disponibles}
                        seleccionados={elegidosProductos}
                        onChange={(ids) => {
                            setElegidosProductos(ids);
                            setError("");
                        }}
                        // En pantallas angostas las dos listas van una debajo de la otra: más bajas para que entren
                        className="max-h-[28vh] lg:max-h-[45vh]"
                    />
                </fieldset>

                {/* ── A qué eventos ──────────────────────────────────────── */}
                <fieldset className="flex min-w-0 flex-col gap-2">
                    <legend className="mb-1 flex w-full items-center justify-between text-sm font-medium text-gray-700">
                        <span>
                            Eventos activos ({elegidosEventos.length} de {eventos.length})
                        </span>
                        <span className="flex gap-3 text-xs font-normal">
                            <button type="button" className="cursor-pointer text-blue-600 hover:underline" onClick={() => elegirTodos(true)}>
                                Todos
                            </button>
                            <button type="button" className="cursor-pointer text-blue-600 hover:underline" onClick={() => elegirTodos(false)}>
                                Ninguno
                            </button>
                        </span>
                    </legend>
                    <ul className="flex max-h-[20vh] lg:max-h-[45vh] flex-col gap-1 overflow-y-auto rounded-lg border border-gray-200 p-2">
                        {eventos.map((evento) => (
                            <li key={evento.id}>
                                <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
                                    <input
                                        type="checkbox"
                                        className="h-4 w-4 cursor-pointer accent-blue-600"
                                        checked={!excluidos.includes(evento.id)}
                                        onChange={() => alternarEvento(evento.id)}
                                    />
                                    <span className="flex-1">{evento.nombre}</span>
                                    <span className="whitespace-nowrap text-gray-500">{fechaArgentina(evento.fechaHoraInicio)}</span>
                                </label>
                            </li>
                        ))}
                    </ul>
                </fieldset>
            </div>

            <p className="text-sm text-gray-500">
                Se agregan a la lista de cada evento elegido. No se quita ningún producto.
            </p>
            {error && <p className="text-sm text-red-500">{error}</p>}

            <div className="grid grid-cols-2 gap-4 border-t border-gray-200 pt-4">
                {/* Mientras se envía, Formulario deshabilita los botones */}
                <Btn type="submit">Agregar productos</Btn>
                <Btn variant="cancel" type="button" onClick={onCancel}>
                    Cancelar
                </Btn>
            </div>
        </Formulario>
    );
};

export default AgregarProductosAEventosForm;
