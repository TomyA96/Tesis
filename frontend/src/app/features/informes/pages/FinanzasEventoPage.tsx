import ContenedorDatos from "../../../ui/componentes/ContenedorDatos";
import GenericTable from "../../../ui/componentes/GenericTable/GenericTable";
import type { Column } from "../../../ui/componentes/GenericTable/GenericTable.types";
import Header from "../../../ui/componentes/Header";
import ChartCard from "../componentes/ChartCard";
import KpiBox from "../componentes/KpiBox";
import AvisosDeDinero from "../componentes/AvisosDeDinero";
import GraficoTorta from "../componentes/GraficoTorta";
import { coincideCon, useInformeEvento } from "../informeEvento";
import { formatPesos } from "../../../utils/formatoPrecio";

const formatoPorcentaje = (valor: number) => `${valor.toLocaleString("es-AR", { maximumFractionDigits: 1 })}%`;

// Una línea de las tablas: un movimiento cargado, o un total calculado (las ventas, las comisiones)
type Linea = {
    id: string | number;
    concepto: string;
    origen: string | null;
    descripcion: string | null;
    monto: number;
    // La calcula el sistema (las ventas, las comisiones): no es un movimiento cargado
    delSistema?: boolean;
};

// Un rubro que se llame igual que una línea del sistema lo aclara
const CONCEPTOS_DEL_SISTEMA = ["Venta de entradas", "Buffet", "Comisiones de locales"];
const conceptoDeRubro = (rubro: string) => (coincideCon(rubro, CONCEPTOS_DEL_SISTEMA) ? `${rubro} (rubro)` : rubro);

// Entradas y Buffet tienen el mismo color en todos los informes
const COLORES_FIJOS: Record<string, string> = { "Venta de entradas": "var(--grafico-teal)", Buffet: "var(--grafico-violeta)" };

// Suma los montos por concepto, para las tortas. Las líneas del sistema no se juntan con un rubro del mismo nombre
const agrupar = (lineas: Linea[]) => {
    const porConcepto = new Map<string, { clave: string; nombre: string; valor: number; color: string | undefined }>();
    for (const l of lineas) {
        const clave = `${l.delSistema ? "sistema" : "rubro"}-${l.concepto}`;
        const actual = porConcepto.get(clave);
        porConcepto.set(clave, {
            clave,
            nombre: l.concepto,
            valor: (actual?.valor ?? 0) + l.monto,
            color: l.delSistema ? COLORES_FIJOS[l.concepto] : undefined,
        });
    }
    return [...porConcepto.values()];
};

/*
    Dos columnas, para que las dos tablas entren una al lado de la otra: el
    origen y la descripción van debajo del concepto. Sin fecha: en el informe
    importa cuánto fue, no cuándo se cargó.
*/
const columnas: Column<Linea>[] = [
    {
        key: "concepto",
        label: "Concepto",
        render: (_, row) => (
            <div className="min-w-0">
                <p className="font-medium text-slate-800">{row.concepto}</p>
                {(row.origen || row.descripcion) && (
                    <p className="text-xs text-slate-400">{[row.origen, row.descripcion].filter(Boolean).join(" · ")}</p>
                )}
            </div>
        ),
    },
    {
        key: "monto",
        label: "Monto",
        render: (_, row) => <span className="block whitespace-nowrap text-right font-semibold tabular-nums">{formatPesos(row.monto)}</span>,
    },
];

/*
    Pestaña Finanzas: siempre del evento completo, sin selector de jornada,
    porque los gastos, los otros ingresos y las rendiciones se cargan por
    evento. Las tablas suman exactamente lo que dicen las tarjetas: además
    de los movimientos cargados, traen las ventas y las comisiones.
*/
const FinanzasEventoPage = () => {
    const { finanzas: f } = useInformeEvento().informe;

    const ingresos: Linea[] = [
        { id: "entradas", concepto: "Venta de entradas", origen: null, descripcion: "Online, locales y puerta", monto: f.entradas, delSistema: true },
        { id: "buffet", concepto: "Buffet", origen: null, descripcion: "Ventas del buffet", monto: f.buffet, delSistema: true },
        ...f.ingresos.map((m) => ({ ...m, concepto: conceptoDeRubro(m.rubro) })),
    ].filter((l) => l.monto > 0);

    const gastos: Linea[] = [
        ...f.gastosDetalle.map((m) => ({ ...m, concepto: conceptoDeRubro(m.rubro) })),
        ...f.comisionesPorLocal.map((c) => ({
            id: `comision-${c.idPuntoVenta}`,
            concepto: "Comisiones de locales",
            origen: c.puntoVenta,
            descripcion: "Según sus rendiciones",
            monto: c.monto,
            delSistema: true,
        })),
    ];

    return (
        <div className="flex flex-col gap-6">
            <section className="grid gap-4 md:grid-cols-3">
                <KpiBox
                    titulo="Ingresos"
                    valor={formatPesos(f.recaudado)}
                    descripcion={
                        <>
                            {`Entradas ${formatPesos(f.entradas)} · Buffet ${formatPesos(f.buffet)} · Otros ${formatPesos(f.otrosIngresos)}`}
                            <AvisosDeDinero {...f} />
                        </>
                    }
                />
                <KpiBox
                    titulo="Gastos"
                    color="warning"
                    valor={formatPesos(f.gastado)}
                    descripcion={`Gastos ${formatPesos(f.gastos)} · Comisiones ${formatPesos(f.comisiones)}`}
                />
                <KpiBox
                    titulo="Resultado"
                    color={f.ganancia < 0 ? "danger" : "success"}
                    valor={formatPesos(f.ganancia)}
                    badge={f.margen === null ? undefined : `Margen ${formatoPorcentaje(f.margen)}`}
                />
            </section>

            <section className="grid gap-6 xl:grid-cols-2">
                <ChartCard titulo="Ingresos" centrado>
                    <GraficoTorta formato={formatPesos} vacio="Sin ingresos registrados" partes={agrupar(ingresos)} />
                </ChartCard>
                <ChartCard titulo="Gastos" centrado>
                    <GraficoTorta formato={formatPesos} vacio="Sin gastos registrados" partes={agrupar(gastos)} />
                </ChartCard>
            </section>

            <section className="grid items-start gap-6 xl:grid-cols-2">
                <ContenedorDatos>
                    <Header titulo="Detalle de ingresos" action={<span className="text-sm font-semibold text-slate-700">Total {formatPesos(f.recaudado)}</span>} />
                    <GenericTable<Linea> columns={columnas} data={ingresos} />
                </ContenedorDatos>

                <ContenedorDatos>
                    <Header titulo="Detalle de gastos" action={<span className="text-sm font-semibold text-slate-700">Total {formatPesos(f.gastado)}</span>} />
                    <GenericTable<Linea> columns={columnas} data={gastos} />
                </ContenedorDatos>
            </section>
        </div>
    );
};

export default FinanzasEventoPage;
