import { formatPrecio } from "../../../utils/formatoPrecio";
import type { Producto } from "../../../services/productosService";
import Etiqueta from "../../../ui/componentes/Etiqueta";

type ListaProductosProps = {
    items: Producto[];
};

// ── COMPONENTE INTERNO: LISTA POR CATEGORÍA ────────────────────────────────────
// Extraemos la lista en su propio componente para no repetir
// el mismo bloque de JSX para Comidas y Bebidas
type ListaCategoriaProps = {
    titulo: string;
    items:  Producto[];
};

const ListaCategoria = ({ titulo, items }: ListaCategoriaProps) => {
    if (items.length === 0) return null;

    return (
        <div className="flex flex-col gap-2">
            {/* h3 — es un subtítulo dentro de un componente, no un título de página */}
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider px-1">
                {titulo}
            </h3>

            <ul className="flex flex-col gap-1">
                {items.map((item) => (
                    <li
                        key={item.id}
                        className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-gray-50 transition-colors"
                    >
                        {/* La etiqueta va debajo del nombre: al lado le quitaba lugar y lo cortaba */}
                        <div className="flex min-w-0 flex-col items-start gap-1">
                            {/* title: si el nombre no entra, se lee entero al pasar el mouse */}
                            <span className="max-w-full text-sm text-gray-700 truncate" title={item.nombre}>
                                {item.nombre}
                            </span>
                            {item.estado === "Descontinuado" && <Etiqueta color="gris">Descontinuado</Etiqueta>}
                        </div>

                        {/* Línea punteada que une visualmente el nombre con el precio */}
                        <span className="flex-1 min-w-4 border-b border-dashed border-gray-200 mb-1" />

                        {/* El precio llega como string (Decimal de Prisma) — Number() antes de formatear */}
                        <span className="text-sm font-medium text-gray-800 tabular-nums whitespace-nowrap">
                            {formatPrecio(Number(item.precio))}
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
};

// ── COMPONENTE PRINCIPAL ───────────────────────────────────────────────────────
const ListarProductosEvento = ({ items }: ListaProductosProps) => {
    // Mismo mensaje y estilo que el estado vacío de GenericTable
    if (items.length === 0) {
        return (
            <div className="flex items-center justify-center py-12 text-center text-gray-400 text-sm">
                No hay productos designados para el evento
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            {/*
                Con todo el ancho, comidas y bebidas van en dos columnas; en la columna angosta (desde 1700px), una debajo de la otra
                (el rango va en una sola regla: con "sm:" aparte, esa pisaba a la de pantallas anchas)
            */}
            <div className="grid grid-cols-1 items-start gap-x-10 gap-y-4 min-[640px]:max-[1700px]:grid-cols-2">
                <ListaCategoria titulo="Comidas" items={items.filter((p) => p.tipo === "Comida")} />
                <ListaCategoria titulo="Bebidas" items={items.filter((p) => p.tipo === "Bebida")} />
            </div>
            {/* Siguen asignados al evento, pero la caja del buffet solo ofrece los disponibles */}
            {items.some((p) => p.estado === "Descontinuado") && (
                <p className="px-1 text-xs text-gray-500">Los productos descontinuados no se ofrecen en el buffet.</p>
            )}
        </div>
    );
};

export default ListarProductosEvento;
