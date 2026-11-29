import ContenedorDatos from "../../../ui/componentes/ContenedorDatos";
import GenericTable from "../../../ui/componentes/GenericTable/GenericTable";
import type { Column } from "../../../ui/componentes/GenericTable/GenericTable.types";
import Header from "../../../ui/componentes/Header";
import ChartCard from "../componentes/ChartCard";
import KpiBox from "../componentes/KpiBox";
import GraficoAnillo from "../componentes/GraficoAnillo";
import BarrasRanking from "../componentes/BarrasRanking";
import SelectorJornada from "../componentes/SelectorJornada";
import { combinarEntradas, jornadasElegidas, useInformeEvento } from "../informeEvento";
import { formatPesos, formatPrecioEntrada } from "../../../utils/formatoPrecio";
import { estaEnVivo, textoSituacionJornada } from "../../../services/informesService";

const formatoPorcentaje = (valor: number) => `${valor.toLocaleString("es-AR", { maximumFractionDigits: 1 })}%`;
const cantidad = (valor: number) => valor.toLocaleString("es-AR");

type FilaLote = ReturnType<typeof combinarEntradas>["lotes"][number];

// Lo que se cobró en el lote ("$ 1.500", o "$ 1.500 a $ 9.000" si cambió); sin ventas, su precio actual
const precioDelLote = ({ precio, precioCobrado }: FilaLote) => {
    if (!precioCobrado) return formatPrecioEntrada(precio);
    const { desde, hasta } = precioCobrado;
    return desde === hasta ? formatPrecioEntrada(desde) : `${formatPrecioEntrada(desde)} a ${formatPrecioEntrada(hasta)}`;
};

/*
    Pestaña Entradas: cuánto se emitió, se vendió y cuánta gente entró, por
    qué canal se vendió y qué lote salió más. El selector de arriba filtra
    todo a una jornada.

    La ocupación (el anillo y las tarjetas "Ingresaron" y "Vendidas sin
    usar") sale solo de las jornadas ya realizadas, como en General: una
    futura sumaría lugares vacíos. Si todavía ninguna se hizo, de la que está
    en vivo; y si no hay ninguna de las dos, se dice por qué no hay dato.
*/
const InformeEntradasEventoPage = () => {
    const { informe, idJornada } = useInformeEvento();
    const elegidas = jornadasElegidas(informe, idJornada);
    const e = combinarEntradas(elegidas);
    // Con varias jornadas a la vista, cada lote necesita decir de cuál es
    const variasJornadas = idJornada === null && informe.jornadas.length > 1;

    const realizadas = elegidas.filter((j) => j.realizada);
    const medidas = realizadas.length > 0 ? realizadas : elegidas.filter((j) => estaEnVivo(j.situacion));
    const o = combinarEntradas(medidas);
    const hayDatos = medidas.length > 0;
    // Solo se aclara cuando no es obvio: se dejó alguna jornada afuera o los números todavía pueden subir
    const aclaracion =
        realizadas.length === 0 ? "En vivo" : realizadas.length < elegidas.length ? "Solo jornadas ya realizadas" : undefined;
    const sinDatos =
        elegidas.length === 1 ? textoSituacionJornada[elegidas[0].situacion] : "Todavía no hay jornadas realizadas";

    const libres = Math.max(o.capacidad - o.asistentes - o.vendidasSinUsar, 0);
    const ocupacion = o.capacidad === 0 ? 0 : (o.asistentes / o.capacidad) * 100;

    const columnas: Column<FilaLote>[] = [
        { key: "descripcion", label: "Lote" },
        ...(variasJornadas ? [{ key: "jornada" as const, label: "Jornada" }] : []),
        { key: "esFisica", label: "Tipo", render: (_, row) => (row.esBoleteria ? "Boletería" : row.esFisica ? "Física" : "Online") },
        { key: "precio", label: "Precio", render: (_, row) => precioDelLote(row) },
        { key: "emitidas", label: "Emitidas" },
        { key: "vendidas", label: "Vendidas" },
        { key: "recaudado", label: "Recaudado", render: (_, row) => formatPesos(row.recaudado) },
    ];

    return (
        <div className="flex flex-col gap-6">
            <SelectorJornada />

            {/* Las tarjetas, una debajo de la otra, al lado de la ocupación: cuentan lo mismo que el anillo */}
            <section className="grid gap-6 xl:grid-cols-[minmax(0,20rem)_1fr]">
                <div className="flex flex-col gap-4">
                    <KpiBox
                        titulo="Entradas emitidas"
                        valor={cantidad(e.emitidas)}
                        descripcion={`${cantidad(e.vendidas)} vendidas · ${formatPesos(e.recaudado)}`}
                    />
                    <KpiBox
                        titulo="Ingresaron"
                        color="success"
                        valor={hayDatos ? cantidad(o.asistentes) : "—"}
                        badge={!hayDatos || o.capacidad === 0 ? undefined : formatoPorcentaje(ocupacion)}
                        descripcion={hayDatos ? `De ${cantidad(o.capacidad)} lugares` : undefined}
                    />
                    <KpiBox
                        titulo="Vendidas sin usar"
                        color="warning"
                        valor={hayDatos ? cantidad(o.vendidasSinUsar) : "—"}
                    />
                </div>

                <ChartCard titulo="Ocupación" subtitulo={hayDatos ? aclaracion : undefined} centrado>
                    {hayDatos ? (
                        <GraficoAnillo
                            maximo="20rem"
                            centroLabel="Ocupación"
                            centroValor={formatoPorcentaje(ocupacion)}
                            partes={[
                                { nombre: "Ingresaron", valor: o.asistentes, color: "var(--grafico-azul)" },
                                { nombre: "Vendidas sin usar", valor: o.vendidasSinUsar, color: "var(--grafico-ambar)" },
                                { nombre: "Lugares libres", valor: libres, color: "var(--grafico-vacio)" },
                            ]}
                        />
                    ) : (
                        <p className="py-12 text-center text-sm text-slate-400">{sinDatos}</p>
                    )}
                </ChartCard>
            </section>

            <section className="grid gap-6 xl:grid-cols-2">
                <ChartCard titulo="Canales de venta">
                    <BarrasRanking
                        formato={(v) => `${cantidad(v)} vendidas`}
                        vacio="Todavía no se vendieron entradas"
                        data={e.canales.map((c) => ({ clave: c.clave, label: c.etiqueta, valor: c.cantidad, detalle: formatPesos(c.monto) }))}
                    />
                    {/* Lo que tienen los locales sin rendir no está en ningún canal todavía */}
                    {e.pendienteRendir.tickets > 0 && (
                        <p className="mt-4 text-xs text-slate-400">
                            Pendiente de rendir: {cantidad(e.pendienteRendir.tickets)} tickets en locales (hasta {formatPesos(e.pendienteRendir.monto)})
                        </p>
                    )}
                </ChartCard>

                <ChartCard titulo="Mix por lote">
                    <BarrasRanking
                        formato={(v) => `${cantidad(v)} vendidas`}
                        data={e.lotes.map((l) => ({
                            clave: l.id,
                            label: l.descripcion,
                            valor: l.vendidas,
                            // La jornada va en la línea de detalle: junto al nombre no entraba y se cortaba.
                            // La boletería no lleva "X de Y": no tiene un cupo previo, sus tickets se crean al vender
                            detalle: [
                                variasJornadas ? l.jornada : null,
                                l.esBoleteria ? null : `${cantidad(l.vendidas)} de ${cantidad(l.emitidas)} (${formatoPorcentaje(l.emitidas === 0 ? 0 : (l.vendidas / l.emitidas) * 100)})`,
                            ]
                                .filter(Boolean)
                                .join(" · "),
                        }))}
                    />
                </ChartCard>
            </section>

            <ContenedorDatos>
                <Header titulo="Detalle por tipo de entrada" />
                <GenericTable<FilaLote> columns={columnas} data={e.lotes} />
            </ContenedorDatos>
        </div>
    );
};

export default InformeEntradasEventoPage;
