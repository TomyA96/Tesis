type FilaOcupacion = {
    clave: string | number;
    label: string;
    // null: no hay ocupación que medir, y sinDatos dice por qué ("Aún no comienza", "Cancelada"...)
    porcentaje: number | null;
    sinDatos: string;
    detalle: string;
    // En vivo: la barra va en verde con esta marca ("En curso", "Ingresos abiertos")
    marcaEnVivo?: string;
};

type BarrasOcupacionProps = {
    data: FilaOcupacion[];
};

const formatoPorcentaje = (valor: number) => `${valor.toLocaleString("es-AR", { maximumFractionDigits: 1 })}%`;

/*
    Una barra por fila que va de 0 a 100% (la capacidad): se compara contra el
    lugar que había, no contra las otras filas. El fondo gris es lo que quedó vacío.
*/
const BarrasOcupacion = ({ data }: BarrasOcupacionProps) => (
    <div className="flex flex-col gap-3">
        {data.map((fila) => (
            <div key={fila.clave} className="grid grid-cols-[minmax(0,9rem)_1fr_3.5rem_5.5rem] items-center gap-3">
                <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-700">{fila.label}</p>
                    {fila.marcaEnVivo && <p className="text-xs font-semibold text-emerald-700">{fila.marcaEnVivo}</p>}
                </div>
                {fila.porcentaje === null ? (
                    <span className="col-span-3 text-xs text-slate-400">{fila.sinDatos}</span>
                ) : (
                    <>
                        <div className="h-2.5 rounded-r bg-slate-100">
                            <div
                                className={`h-full rounded-r ${fila.marcaEnVivo ? "bg-emerald-500" : "bg-blue-600"}`}
                                style={{ width: `${Math.min(fila.porcentaje, 100)}%` }}
                            />
                        </div>
                        <span className="text-right text-xs font-semibold tabular-nums text-slate-700">{formatoPorcentaje(fila.porcentaje)}</span>
                        <span className="text-right text-xs tabular-nums text-slate-400">{fila.detalle}</span>
                    </>
                )}
            </div>
        ))}
    </div>
);

export default BarrasOcupacion;
