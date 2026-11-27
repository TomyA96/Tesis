import type { Column } from "../../../ui/componentes/GenericTable/GenericTable.types";
import type { Perfil } from "../../../services/perfilesService";

export const columnasPerfiles: Column<Perfil>[] = [
{
    key: "nombre",
    label: "Perfil",

},
{
    key: "descripcion",
    label: "Descripción",
},
];
