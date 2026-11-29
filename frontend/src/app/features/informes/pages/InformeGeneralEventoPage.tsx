import ChartCard from "../componentes/ChartCard";
import KpiBox from "../componentes/KpiBox";
import AvisosDeDinero from "../componentes/AvisosDeDinero";
import BarraComposicion from "../componentes/BarraComposicion";
import BarrasApiladas from "../componentes/BarrasApiladas";
import BarrasOcupacion from "../componentes/BarrasOcupacion";
import { estaEnVivo, textoSituacionJornada } from "../../../services/informesService";
import { nombreDeJornada, useInformeEvento } from "../informeEvento";
import { formatPesos } from "../../../utils/formatoPrecio";

const formatoPorcentaje = (valor: number) => `${valor.toLocaleString("es-AR", { maximumFractionDigits: 1 })}%`;

/*
    Pestaña General: el evento completo en cuatro números, cuánto dejó cada
    persona que vino y, si tuvo más de una jornada, cómo le fue a cada una
    (ocupación y recaudación).
*/
const InformeGeneralEventoPage = () => {
    const { informe } = useInformeEvento();
    const { finanzas, jornadas } = informe;

    // Ocupación solo de las jornadas que ya se hicieron (una futura daría 0%)
    const realizadas = jornadas.filter((j) => j.realizada);
    const asistentes = realizadas.reduce((suma, j) => suma + j.entradas.asistentes, 0);
    const capacidad = realizadas.reduce((suma, j) => suma + j.capacidad, 0);
    const ocupacion = capacidad === 0 ? null : (asistentes / capacidad) * 100;
    // Lo que está pasando ahora: se muestra aparte, no entra en los totales
    const enCurso = jornadas.filter((j) => estaEnVivo(j.situacion));

    /*
        De los que compraron entrada para una jornada que ya pasó, cuántos
        fueron. Se calcula con las vendidas (no con los asistentes, que pueden
        incluir tickets que entraron sin venta registrada).
    */
    const vendidasRealizadas = realizadas.reduce((suma, j) => suma + j.entradas.vendidas, 0);
    const vendidasUsadas = realizadas.reduce((suma, j) => suma + j.entradas.vendidas - j.entradas.vendidasSinUsar, 0);
    const porPersona = (monto: number) => (asistentes === 0 ? "—" : formatPesos(Math.round(monto / asistentes)));
    // Lo recaudado en las jornadas ya realizadas, las mismas de las que se cuentan los asistentes
    const entradasRealizadas = realizadas.reduce((suma, j) => suma + j.entradas.recaudado, 0);
    const buffetRealizadas = realizadas.reduce((suma, j) => suma + j.buffet.total, 0);
    /*
        Gasto promedio: lo que gastó cada persona que vino (entrada + buffet).
        No usa todo lo recaudado: los otros ingresos (un sponsor, por ejemplo)
        no salen del bolsillo de los asistentes, y la preventa de una jornada
        que todavía no se hizo no tiene a quién repartirse.
        Promedio de asistencia: de las entradas vendidas para jornadas que ya
        pasaron, cuántas se usaron.
    */
    const indicadores = [
        { titulo: "Gasto promedio", valor: porPersona(entradasRealizadas + buffetRealizadas) },
        { titulo: "Gasto en buffet", valor: porPersona(buffetRealizadas) },
        {
            titulo: "Promedio de asistencia",
            valor: vendidasRealizadas === 0 ? "—" : formatoPorcentaje((vendidasUsadas / vendidasRealizadas) * 100),
        },
    ];

    return (
        <div className="flex flex-col gap-6">
            <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <KpiBox
                    titulo="Recaudado"
                    valor={formatPesos(finanzas.recaudado)}
                    descripcion={
                        <>
                            <BarraComposicion
                                formato={formatPesos}
                                partes={[
                                    { nombre: "Entradas", valor: finanzas.entradas, color: "var(--grafico-teal)" },
                                    { nombre: "Buffet", valor: finanzas.buffet, color: "var(--grafico-violeta)" },
                                    { nombre: "Otros ingresos", valor: finanzas.otrosIngresos, color: "var(--grafico-ambar)" },
                                ]}
                            />
                            <AvisosDeDinero {...finanzas} />
                        </>
                    }
                />
                <KpiBox
                    titulo="Gastado"
                    color="warning"
                    valor={formatPesos(finanzas.gastado)}
                    descripcion={`Gastos ${formatPesos(finanzas.gastos)} · Comisiones ${formatPesos(finanzas.comisiones)}`}
                />
                <KpiBox
                    titulo="Ganancia"
                    color={finanzas.ganancia < 0 ? "danger" : "success"}
                    valor={formatPesos(finanzas.ganancia)}
                    badge={finanzas.margen === null ? undefined : `Margen ${formatoPorcentaje(finanzas.margen)}`}
                />
                <KpiBox
                    titulo="Asistencia"
                    valor={asistentes.toLocaleString("es-AR")}
                    badge={ocupacion === null ? undefined : `Ocupación ${formatoPorcentaje(ocupacion)}`}
                />
            </section>

            <ChartCard titulo="Indicadores por persona" subtitulo="Solo jornadas ya realizadas">
                <div className="grid gap-3 sm:grid-cols-3">
                    {indicadores.map((i) => (
                        <div key={i.titulo} className="rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{i.titulo}</p>
                            <p className="mt-2 text-xl font-bold tabular-nums text-slate-900">{i.valor}</p>
                        </div>
                    ))}
                </div>
            </ChartCard>

            {/* Con una sola jornada no hay nada que comparar, salvo que esté en curso y se quiera seguir */}
            {(jornadas.length > 1 || enCurso.length > 0) && (
                <section className="grid gap-6 xl:grid-cols-2">
                    <ChartCard titulo="Ocupación por jornada">
                        <BarrasOcupacion
                            data={jornadas.map((j) => ({
                                clave: j.id,
                                label: nombreDeJornada(j),
                                porcentaje:
                                    (j.realizada || estaEnVivo(j.situacion)) && j.capacidad > 0
                                        ? (j.entradas.asistentes / j.capacidad) * 100
                                        : null,
                                marcaEnVivo: estaEnVivo(j.situacion) ? textoSituacionJornada[j.situacion] : undefined,
                                sinDatos: textoSituacionJornada[j.situacion],
                                detalle: `${j.entradas.asistentes} / ${j.capacidad}`,
                            }))}
                        />
                    </ChartCard>
                    <ChartCard titulo="Recaudación por jornada">
                        <BarrasApiladas
                            formato={formatPesos}
                            series={[
                                { nombre: "Entradas", color: "var(--grafico-teal)" },
                                { nombre: "Buffet", color: "var(--grafico-violeta)" },
                            ]}
                            data={jornadas.map((j) => ({
                                clave: j.id,
                                label: nombreDeJornada(j),
                                valores: [j.entradas.recaudado, j.buffet.total],
                            }))}
                        />
                    </ChartCard>
                </section>
            )}
        </div>
    );
};

export default InformeGeneralEventoPage;
