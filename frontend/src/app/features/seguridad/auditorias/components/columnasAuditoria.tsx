import type { Column } from "../../../../ui/componentes/GenericTable/GenericTable.types";
import Etiqueta from "../../../../ui/componentes/Etiqueta";
import { fechaCortaConDia, horaArgentina } from "../../../../utils/zonaHoraria";
import { quienLoHizo, type RegistroAuditoria } from "../../../../services/auditoriasService";

// Las columnas de un registro de auditoría: las usan la pantalla de Auditorías y las alertas del panel
export const columnasAuditoria: Column<RegistroAuditoria>[] = [
    {
        key: "fecha",
        label: "Fecha",
        render: (_, r) => (
            <div className="flex flex-col whitespace-nowrap">
                <span>{fechaCortaConDia(r.fecha)}</span>
                <span className="text-xs text-gray-500">{horaArgentina(r.fecha)}</span>
            </div>
        ),
    },
    {
        key: "usuario",
        label: "Usuario",
        render: (_, r) => (
            <div className="flex flex-col">
                <span className="font-medium text-gray-900">{quienLoHizo(r)}</span>
                {r.usuario && <span className="text-xs text-gray-500">{r.usuario.nombre}</span>}
            </div>
        ),
    },
    {
        key: "accion",
        label: "Acción",
        render: (_, r) => (
            <div className="flex flex-col">
                <span>{r.accion}</span>
                {r.modulo && <span className="text-xs text-gray-500">{r.modulo}</span>}
            </div>
        ),
    },
    {
        key: "descripcion",
        label: "Detalle",
        render: (_, r) => <span className="block max-w-xl whitespace-normal text-sm text-gray-700">{r.descripcion}</span>,
    },
    {
        key: "ip",
        label: "IP",
        render: (_, r) => <span className="whitespace-nowrap text-sm text-gray-600">{r.ip ?? "—"}</span>,
    },
    {
        key: "exito",
        label: "Resultado",
        render: (_, r) => <Etiqueta color={r.exito ? "verde" : "rojo"}>{r.exito ? "Éxito" : "Fracaso"}</Etiqueta>,
    },
];
