import type { AvisosDeDinero as Avisos } from "../../../services/informesService";
import { formatPesos } from "../../../utils/formatoPrecio";

const entradas = (n: number) => `${n.toLocaleString("es-AR")} ${n === 1 ? "entrada" : "entradas"}`;

/*
    Debajo de lo recaudado: qué parte puede tener que devolverse y cuál todavía
    no entregaron los locales. Cada aviso aparece solo si hay algo pendiente.
*/
const AvisosDeDinero = ({ pendienteDevolver, deudaLocales }: Avisos) => {
    const { solicitudes, sinSolicitud } = pendienteDevolver;
    const avisos = [
        solicitudes.cantidad > 0 &&
            `Pendiente de devolver: ${entradas(solicitudes.cantidad)} con solicitud (${formatPesos(solicitudes.monto)})`,
        sinSolicitud.cantidad > 0 &&
            `De jornadas canceladas, todavía sin solicitud: ${entradas(sinSolicitud.cantidad)} (${formatPesos(sinSolicitud.monto)})`,
        deudaLocales > 0 && `Incluye ${formatPesos(deudaLocales)} que los locales todavía no entregaron`,
    ].filter((aviso) => typeof aviso === "string");

    if (avisos.length === 0) return null;
    return (
        <ul aria-label="Avisos sobre lo recaudado" className="mt-3 flex flex-col gap-1 text-xs font-medium text-amber-700">
            {avisos.map((aviso) => (
                <li key={aviso}>{aviso}</li>
            ))}
        </ul>
    );
};

export default AvisosDeDinero;
