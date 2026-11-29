import Etiqueta from "../../../ui/componentes/Etiqueta";
import { cn } from "../../../../lib/cn";
import { TIPOS_PRODUCTO, type Producto, type TipoProducto } from "../../../services/productosService";
import { colorTipoProducto } from "../productos.columns";
import { formatPrecio } from "../../../utils/formatoPrecio";

type SelectorProductosProps = {
    // Los productos que se pueden marcar
    productos: Producto[];
    // Ids de los que están marcados
    seleccionados: number[];
    // Avisa al formulario padre cuál es la nueva selección
    onChange: (seleccionados: number[]) => void;
    className?: string;
};

const titulosTipo: Record<TipoProducto, string> = {
    Comida: "Comidas",
    Bebida: "Bebidas",
};

/*
    Mismo patrón que SelectorRubros: una tarjeta por tipo, con contador y atajo
    "Todos". Lo usan la lista de un evento y el agregado a varios eventos.
*/
const SelectorProductos = ({ productos, seleccionados, onChange, className }: SelectorProductosProps) => {
    const toggleProducto = (idProducto: number) => {
        onChange(
            seleccionados.includes(idProducto)
                ? seleccionados.filter((id) => id !== idProducto)
                : [...seleccionados, idProducto],
        );
    };

    const toggleTipo = (idsTipo: number[], todosMarcados: boolean) => {
        onChange(
            todosMarcados
                ? seleccionados.filter((id) => !idsTipo.includes(id))
                : [...new Set([...seleccionados, ...idsTipo])],
        );
    };

    return (
        <div className={cn("grid max-h-96 grid-cols-1 gap-3 overflow-y-auto pr-1 md:grid-cols-2", className)}>
            {TIPOS_PRODUCTO.map((tipo) => {
                const productosTipo = productos.filter((producto) => producto.tipo === tipo);
                const idsTipo = productosTipo.map((producto) => producto.id);
                const cantidadMarcados = idsTipo.filter((id) => seleccionados.includes(id)).length;
                const todosMarcados = idsTipo.length > 0 && cantidadMarcados === idsTipo.length;

                return (
                    <div key={tipo} className="rounded-lg border border-gray-200">
                        {/* Encabezado del tipo: etiqueta de color, contador y atajo "Todos" */}
                        <div className="flex items-center justify-between gap-2 rounded-t-lg border-b border-gray-200 bg-gray-50 px-3 py-2">
                            <span className="flex items-center gap-2">
                                <Etiqueta color={colorTipoProducto[tipo]}>{titulosTipo[tipo]}</Etiqueta>
                                <span className="text-xs text-gray-500">
                                    {cantidadMarcados}/{idsTipo.length}
                                </span>
                            </span>

                            {idsTipo.length > 0 && (
                                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-gray-600">
                                    <input
                                        type="checkbox"
                                        className="h-4 w-4 cursor-pointer accent-blue-600"
                                        checked={todosMarcados}
                                        onChange={() => toggleTipo(idsTipo, todosMarcados)}
                                    />
                                    Todos
                                </label>
                            )}
                        </div>

                        {productosTipo.length === 0 ? (
                            <p className="px-3 py-6 text-center text-sm text-gray-400">
                                No hay {titulosTipo[tipo].toLowerCase()} disponibles
                            </p>
                        ) : (
                            <ul className="flex flex-col gap-0.5 p-2">
                                {productosTipo.map((producto) => (
                                    <li key={producto.id}>
                                        {/* El label envuelve al checkbox: se puede hacer click en toda la fila */}
                                        <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
                                            <input
                                                type="checkbox"
                                                className="h-4 w-4 cursor-pointer accent-blue-600"
                                                checked={seleccionados.includes(producto.id)}
                                                onChange={() => toggleProducto(producto.id)}
                                            />
                                            <span className="flex-1 truncate">{producto.nombre}</span>
                                            {producto.estado === "Descontinuado" && (
                                                <Etiqueta color="gris">Descontinuado</Etiqueta>
                                            )}
                                            <span className="tabular-nums text-gray-500">
                                                {formatPrecio(Number(producto.precio))}
                                            </span>
                                        </label>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                );
            })}
        </div>
    );
};

export default SelectorProductos;
