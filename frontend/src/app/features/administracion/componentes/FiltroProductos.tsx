import Input from "../../../ui/componentes/Input";
import Select from "../../../ui/componentes/Select";
import Btn from "../../../ui/componentes/Btn";
import ContenedorFiltros from "../../../ui/componentes/ContenedorFiltros";
import {
    opcionesTipoProducto,
    opcionesEstadoProducto,
    type Producto,
    type TipoProducto,
    type EstadoProducto,
} from "../../../services/productosService";
import { contiene } from "../../../utils/texto";

export type FiltrosProductos = {
    texto: string;
    tipo: TipoProducto | "";
    estado: EstadoProducto | "";
};

// Así se entra a la pantalla, y a esto vuelve "Limpiar Filtros": los descontinuados se ven eligiéndolo en Estado
export const filtrosProductosIniciales: FiltrosProductos = { texto: "", tipo: "", estado: "Disponible" };

export const aplicarFiltrosProductos = (productos: Producto[], filtros: FiltrosProductos) => {
    return productos.filter((producto) => {
        const coincideTexto = contiene(producto.nombre, filtros.texto);
        const coincideTipo = filtros.tipo === "" || producto.tipo === filtros.tipo;
        const coincideEstado = filtros.estado === "" || producto.estado === filtros.estado;
        return coincideTexto && coincideTipo && coincideEstado;
    });
};

type FiltroProductosProps = {
    filtros: FiltrosProductos;
    onChange: (filtros: FiltrosProductos) => void;
};

const FiltroProductos = ({ filtros, onChange }: FiltroProductosProps) => {
    return (
        <ContenedorFiltros>
            <div className="flex gap-6 items-end">
                <Input
                    type="text"
                    placeholder="Buscar producto por nombre"
                    className="min-w-[400px]"
                    value={filtros.texto}
                    onChange={(e) => onChange({ ...filtros, texto: e.target.value })}
                />
                <Select
                    label="Tipo"
                    name="tipo"
                    className="min-w-[150px]"
                    opciones={[{ label: "Todos", value: "" }, ...opcionesTipoProducto]}
                    value={filtros.tipo}
                    onChange={(e) => onChange({ ...filtros, tipo: e.target.value as TipoProducto | "" })}
                />
                <Select
                    label="Estado"
                    name="estado"
                    className="min-w-[170px]"
                    opciones={[{ label: "Todos", value: "" }, ...opcionesEstadoProducto]}
                    value={filtros.estado}
                    onChange={(e) => onChange({ ...filtros, estado: e.target.value as EstadoProducto | "" })}
                />
            </div>
            <div className="flex items-end">
                <Btn variant="outline" onClick={() => onChange(filtrosProductosIniciales)}>
                    Limpiar Filtros
                </Btn>
            </div>
        </ContenedorFiltros>
    );
};

export default FiltroProductos;
