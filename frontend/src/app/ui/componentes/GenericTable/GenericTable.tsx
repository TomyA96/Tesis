
// components/GenericTable/GenericTable.tsx
import type { ReactNode } from "react";
import type { Column } from "../GenericTable/GenericTable.types";
import { cn } from "../../../../lib/cn";

type GenericTableProps<T extends {id: number | string}> = {
  columns: Column<T>[];   
  data: T[];
  actions?: (row: T) => ReactNode;
  // Menos margen a los costados de cada celda: para tablas de muchas columnas
  compacta?: boolean;
  // En PC, la columna de acciones queda a la vista aunque la tabla no entre y se desplace de costado.
  // No en pantallas chicas: taparía buena parte de la tabla.
  accionesFijas?: boolean;
};

const GenericTable = <T extends {id: number | string}>({
  columns,
  data,
  actions,
  compacta = false,
  accionesFijas = false,
}: GenericTableProps<T>) => {
  const margen = compacta ? "px-2.5" : "px-6";
  // La celda fija necesita fondo propio (las otras columnas pasan por detrás) y una sombra que marque el borde
  const fija = (fondo: string) => accionesFijas && cn("lg:sticky lg:right-0 lg:shadow-[-6px_0_6px_-6px_rgb(0_0_0/0.25)]", fondo);

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full border-collapse">

        <thead>
          <tr className="bg-gray-50 border-b-2 border-gray-200">
            {columns.map((col) => (
              <th
                key={col.label}
                className={cn(margen, "py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider")}
              >
                {col.label}   
              </th>
            ))}
            {actions && (
              <th className={cn(margen, "py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider", fija("lg:bg-gray-50"))}>
                Acciones
              </th>
            )}
          </tr>
        </thead>

        <tbody>
          {data.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length + (actions ? 1 : 0)}
                className="text-center py-12 text-gray-400 text-sm"
              >
                No hay datos para mostrar
              </td>
            </tr>
          ) : (
            data.map((row) => (
              <tr
                key={row.id}  // antes: key={i} con el índice — ahora usamos el id real
                className="group border-b border-gray-100 hover:bg-gray-50 transition-colors last:border-none"
              >
                {columns.map((col) => (
                  <td key={col.label} className={cn(margen, "py-4 text-sm text-gray-700")}>
                    {col.render
                      ? col.render(row[col.key], row)  // si tiene renderer, lo usa
                      : String(row[col.key] ?? "")}    
                  </td>
                ))}
                {actions && (
                  <td className={cn(margen, "py-4", fija("lg:bg-white lg:group-hover:bg-gray-50"))}>
                    <div className="flex gap-2 justify-center">
                      {actions(row)}
                    </div>
                  </td>
                )}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
};

export default GenericTable;