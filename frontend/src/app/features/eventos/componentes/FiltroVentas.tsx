import Input from "../../../ui/componentes/Input";
import Select from "../../../ui/componentes/Select";
import Btn from "../../../ui/componentes/Btn";
import ContenedorFiltros from "../../../ui/componentes/ContenedorFiltros";
import {
    CANALES,
    ESTADOS_VENDIDOS,
    nombreCanal,
    type Canal,
    type EstadoVendido,
    type FiltrosTickets,
    type OpcionesVentas,
} from "../../../services/ventasService";

type FiltroVentasProps = {
    opciones: OpcionesVentas;
    filtros: FiltrosTickets;
    // El texto de búsqueda va aparte: se escribe al instante y se aplica un momento después (ver VentasPage)
    texto: string;
    onTexto: (texto: string) => void;
    onCambio: (cambio: Partial<FiltrosTickets>) => void;
    onLimpiar: () => void;
};

const nombreEstado: Record<EstadoVendido, string> = {
    Vendido: "Vendido (sin usar)",
    Usado: "Usado",
    Reembolsado: "Reembolsado",
};

// "" en un Select es "Todos": se manda como undefined (sin filtro)
const numeroODefinido = (valor: string) => (valor === "" ? undefined : Number(valor));

// Los filtros de los tickets vendidos de una jornada: en "Lote" solo aparecen los de esa jornada
const FiltroVentas = ({ opciones, filtros, texto, onTexto, onCambio, onLimpiar }: FiltroVentasProps) => {
    const lotes = opciones.lotes.filter((l) => l.idJornada === filtros.idJornada);

    return (
        <ContenedorFiltros>
            <div className="flex flex-wrap items-end gap-4">
                <Input
                    name="buscar"
                    label="Buscar"
                    type="search"
                    placeholder="N° de ticket u orden, código QR, comprador o DNI"
                    className="min-w-[320px]"
                    value={texto}
                    onChange={(e) => onTexto(e.target.value)}
                />
                <Select
                    label="Lote"
                    name="idEntrada"
                    value={filtros.idEntrada ?? ""}
                    onChange={(e) => onCambio({ idEntrada: numeroODefinido(e.target.value) })}
                    opciones={[{ value: "", label: "Todos" }, ...lotes.map((l) => ({ value: l.id, label: l.descripcion }))]}
                />
                <Select
                    label="Estado"
                    name="estado"
                    value={filtros.estado ?? ""}
                    onChange={(e) => onCambio({ estado: (e.target.value || undefined) as EstadoVendido | undefined })}
                    opciones={[{ value: "", label: "Todos" }, ...ESTADOS_VENDIDOS.map((e) => ({ value: e, label: nombreEstado[e] }))]}
                />
                <Select
                    label="Canal de venta"
                    name="canal"
                    value={filtros.canal ?? ""}
                    onChange={(e) => onCambio({ canal: (e.target.value || undefined) as Canal | undefined })}
                    opciones={[{ value: "", label: "Todos" }, ...CANALES.map((c) => ({ value: c, label: nombreCanal[c] }))]}
                />
            </div>
            <div className="flex items-end">
                <Btn variant="outline" className="min-w-[120px]" onClick={onLimpiar}>
                    Limpiar filtros
                </Btn>
            </div>
        </ContenedorFiltros>
    );
};

export default FiltroVentas;
