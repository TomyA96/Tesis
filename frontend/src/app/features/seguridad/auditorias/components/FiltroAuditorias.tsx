import Input from "../../../../ui/componentes/Input";
import Select from "../../../../ui/componentes/Select";
import Btn from "../../../../ui/componentes/Btn";
import ContenedorFiltros from "../../../../ui/componentes/ContenedorFiltros";
import type { FiltrosAuditoria, Modulo, OpcionesAuditoria } from "../../../../services/auditoriasService";

type FiltroAuditoriasProps = {
    opciones: OpcionesAuditoria;
    filtros: FiltrosAuditoria;
    // El texto de búsqueda va aparte: se escribe al instante y se aplica un momento después (ver AuditoriasPage)
    texto: string;
    onTexto: (texto: string) => void;
    onCambio: (cambio: Partial<FiltrosAuditoria>) => void;
    onLimpiar: () => void;
};

// "" en un Select es "Todos": se manda como undefined (sin filtro)
const oIndefinido = (valor: string) => valor || undefined;

const FiltroAuditorias = ({ opciones, filtros, texto, onTexto, onCambio, onLimpiar }: FiltroAuditoriasProps) => (
    <ContenedorFiltros>
        <div className="flex flex-wrap items-end gap-4">
            <Input
                name="buscar"
                label="Buscar"
                type="search"
                placeholder="Usuario o detalle (un nombre, un monto...)"
                className="min-w-[280px]"
                value={texto}
                onChange={(e) => onTexto(e.target.value)}
            />
            <Select
                label="Usuario"
                name="idUsuario"
                value={filtros.idUsuario ?? ""}
                onChange={(e) => onCambio({ idUsuario: e.target.value ? Number(e.target.value) : undefined })}
                opciones={[
                    { value: "", label: "Todos" },
                    ...opciones.usuarios.map((u) => ({ value: u.id, label: u.eliminado ? `${u.usuario} (eliminado)` : u.usuario })),
                ]}
            />
            <Select
                label="Módulo"
                name="modulo"
                value={filtros.modulo ?? ""}
                onChange={(e) => onCambio({ modulo: oIndefinido(e.target.value) as Modulo | undefined })}
                opciones={[{ value: "", label: "Todos" }, ...opciones.modulos.map((m) => ({ value: m, label: m }))]}
            />
            <Select
                label="Resultado"
                name="exito"
                value={filtros.exito ?? ""}
                onChange={(e) => onCambio({ exito: oIndefinido(e.target.value) as "si" | "no" | undefined })}
                opciones={[
                    { value: "", label: "Todos" },
                    { value: "si", label: "Éxito" },
                    { value: "no", label: "Fracaso" },
                ]}
            />
            <Input
                name="desde"
                label="Desde"
                type="date"
                value={filtros.desde ?? ""}
                max={filtros.hasta}
                onChange={(e) => onCambio({ desde: oIndefinido(e.target.value) })}
            />
            <Input
                name="hasta"
                label="Hasta"
                type="date"
                value={filtros.hasta ?? ""}
                min={filtros.desde}
                onChange={(e) => onCambio({ hasta: oIndefinido(e.target.value) })}
            />
        </div>
        <div className="flex items-end">
            <Btn variant="outline" className="min-w-[120px]" onClick={onLimpiar}>
                Limpiar filtros
            </Btn>
        </div>
    </ContenedorFiltros>
);

export default FiltroAuditorias;
