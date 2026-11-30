import { useEffect, useState } from "react";
import { CircleAlert } from "lucide-react";
import ContenedorDatos from "../../../ui/componentes/ContenedorDatos";
import LinkBtn from "../../../ui/componentes/LinkBtn";
import { RUTAS } from "../../../constantes/Rutas";
import { useAuth } from "../../../context/AuthContext";
import { getDevolucionesPendientes, type DevolucionesPendientes } from "../../../services/reembolsosService";
import { getPagosADevolver } from "../../../services/ventasService";
import { textoPagos, textoSolicitudes } from "../utils/textosDevoluciones";

type DevolucionesDelEventoProps = {
    idEvento: number;
    // Cambia cuando la pantalla del evento se recarga (por ejemplo, al cancelar): se vuelve a consultar
    actualizacion: unknown;
};

/*
    Las compras online y las devoluciones de un evento, con lo que está
    pendiente a la vista: en rojo lo que hay que resolver y en gris lo que se
    vendió y todavía nadie reclamó. Cada aviso y cada botón se muestran solo a
    quien puede entrar a esa pantalla.
*/
const DevolucionesDelEvento = ({ idEvento, actualizacion }: DevolucionesDelEventoProps) => {
    const { puede } = useAuth();
    const veOrdenes = puede("ventas.ver");
    const veReembolsos = puede("reembolsos.aprobar");
    const [devoluciones, setDevoluciones] = useState<DevolucionesPendientes | null>(null);
    const [pagos, setPagos] = useState(0);
    const [error, setError] = useState(false);

    useEffect(() => {
        // Si la pantalla se recarga antes de que respondan, la respuesta vieja se descarta
        let vigente = true;
        Promise.all([
            veReembolsos ? getDevolucionesPendientes(idEvento) : null,
            veOrdenes ? getPagosADevolver(idEvento) : null,
        ])
            .then(([deReembolsos, deOrdenes]) => {
                if (!vigente) return;
                setDevoluciones(deReembolsos);
                setPagos(deOrdenes?.[0]?.pagos ?? 0);
                setError(false);
            })
            .catch(() => {
                if (vigente) setError(true);
            });
        return () => {
            vigente = false;
        };
    }, [idEvento, actualizacion, veOrdenes, veReembolsos]);

    const pendiente = devoluciones?.eventos[0];
    const sinSolicitud = devoluciones?.sinSolicitud ?? 0;

    return (
        <ContenedorDatos className="gap-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-lg font-semibold text-gray-900">Ventas online y devoluciones</h2>
                <div className="flex flex-wrap gap-2">
                    {veOrdenes && (
                        <LinkBtn to={RUTAS.eventos.ordenes(idEvento)} variant="outline" size="sm">
                            Órdenes online
                        </LinkBtn>
                    )}
                    {/* También sin jornadas suspendidas o canceladas: se puede devolver por excepción */}
                    {veReembolsos && (
                        <LinkBtn to={RUTAS.eventos.reembolsos(idEvento)} variant="outline" size="sm">
                            Reembolsos
                        </LinkBtn>
                    )}
                </div>
            </div>
            {error && <p role="alert" className="text-sm text-red-600">No se pudo consultar si hay devoluciones pendientes</p>}
            {(pendiente || pagos > 0 || sinSolicitud > 0) && (
                <ul className="flex flex-col gap-2 text-sm">
                    {pendiente && <Aviso>{textoSolicitudes(pendiente.solicitudes, pendiente.monto)}</Aviso>}
                    {pagos > 0 && <Aviso>{textoPagos(pagos)}</Aviso>}
                    {sinSolicitud > 0 && (
                        <li className="text-gray-500">
                            {sinSolicitud === 1
                                ? "1 entrada vendida sin solicitud de devolución: se carga si la persona se presenta"
                                : `${sinSolicitud} entradas vendidas sin solicitud de devolución: se cargan si la persona se presenta`}
                        </li>
                    )}
                </ul>
            )}
        </ContenedorDatos>
    );
};

const Aviso = ({ children }: { children: string }) => (
    <li className="flex items-center gap-2 rounded-lg bg-red-50 px-4 py-2 font-medium text-red-700">
        <CircleAlert className="h-4 w-4 shrink-0" />
        {children}
    </li>
);

export default DevolucionesDelEvento;
