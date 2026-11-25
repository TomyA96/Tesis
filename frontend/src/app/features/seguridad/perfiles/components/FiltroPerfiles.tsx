import Input from "../../../../ui/componentes/Input";
import Select from "../../../../ui/componentes/Select";
import ContenedorFiltros from "../../../../ui/componentes/ContenedorFiltros";
import Btn from "../../../../ui/componentes/Btn";
import type { Perfil } from "../../../../services/perfilesService";
import { MODULOS_PERMISOS, moduloDePermiso, type ModuloPermiso } from "../utils/modulosPermisos";

export type FiltrosPerfiles = {
    texto: string;
    modulo: ModuloPermiso | "";
};

export const filtrosPerfilesVacios: FiltrosPerfiles = { texto: "", modulo: "" };

const sinTildes = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// El texto busca en el nombre del perfil y en sus permisos; el módulo deja los perfiles con al menos un permiso de ese módulo
export const aplicarFiltrosPerfiles = (perfiles: Perfil[], filtros: FiltrosPerfiles) => {
    const texto = sinTildes(filtros.texto.trim());

    return perfiles.filter((perfil) => {
        const permisos = perfil.permisos?.map((p) => p.permiso) ?? [];
        const coincideTexto =
            texto === "" ||
            sinTildes(perfil.nombre).includes(texto) ||
            permisos.some((p) => sinTildes(p.codigo).includes(texto) || sinTildes(p.descripcion ?? "").includes(texto));
        const coincideModulo = filtros.modulo === "" || permisos.some((p) => moduloDePermiso(p.codigo) === filtros.modulo);
        return coincideTexto && coincideModulo;
    });
};

type FiltroPerfilesProps = {
    filtros: FiltrosPerfiles;
    onChange: (filtros: FiltrosPerfiles) => void;
};

const FiltroPerfiles = ({ filtros, onChange }: FiltroPerfilesProps) => (
    <ContenedorFiltros>
        <div className="flex gap-6 items-end min-w-1/2">
            <Input
                type="text"
                value={filtros.texto}
                placeholder="Buscar perfil por nombre o permiso"
                className="min-w-[500px]"
                onChange={(e) => onChange({ ...filtros, texto: e.target.value })}
            />
            <Select
                label="Módulo"
                className="min-w-40"
                opciones={[{ label: "Todos", value: "" }, ...MODULOS_PERMISOS.map((m) => ({ label: m, value: m }))]}
                value={filtros.modulo}
                onChange={(e) => onChange({ ...filtros, modulo: e.target.value as ModuloPermiso | "" })}
            />
        </div>
        <div className="flex items-end">
            <Btn variant="outline" onClick={() => onChange(filtrosPerfilesVacios)}>
                Limpiar Filtros
            </Btn>
        </div>
    </ContenedorFiltros>
);

export default FiltroPerfiles;
