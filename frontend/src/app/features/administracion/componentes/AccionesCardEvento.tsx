import { useEffect, useState } from "react";
import { useAuth } from "../../../context/AuthContext";
import { PERMISOS_ADMINISTRAR_EVENTO, cargaRapidaVencida, cuentasCerradas } from "../administracion.config";
import Btn from "../../../ui/componentes/Btn";
import LinkBtn from "../../../ui/componentes/LinkBtn";
import { RUTAS } from "../../../constantes/Rutas";
import GastoModal from "../modales/GastoModal";
import IngresoModal from "../modales/IngresoModal";
import type { Rubro } from "../../../services/rubrosService";
import type { Proveedor } from "../../../services/proveedoresService";
import type { FuenteIngreso } from "../../../services/fuentesIngresoService";
import SiPuede from "../../../ui/navegacion/SiPuede";

type ModalRegistrar = "nuevoGasto" | "nuevoIngreso" | null;

const DURACION_AVISO_MS = 5000;

type AccionesCardEventoProps = {
    idEvento: number;
    // Fin de la última jornada: define hasta cuándo se ofrece la carga rápida
    finDelEvento: string;
    rubros: Rubro[];
    proveedores: Proveedor[];
    fuentes: FuenteIngreso[];
};

/*
    Se arma desde AdministracionHomePage (que es quien tiene rubros y proveedores) y se le
    pasa a CardEvent como acciones: así CardEvent no necesita recibir datos que
    no usa solo para pasárselos a los modales.
*/
const AccionesCardEvento = ({ idEvento, finDelEvento, rubros, proveedores, fuentes }: AccionesCardEventoProps) => {
    const { puede, esAdministrador } = useAuth();
    const [modalActivo, setModalActivo] = useState<ModalRegistrar>(null);
    const cerrarModal = () => setModalActivo(null);

    /*
        Confirmación de lo que se acaba de registrar. Desde acá no se ve la
        lista, y quien solo carga tampoco puede abrirla: sin el aviso no sabría
        si se guardó y podría cargar dos veces lo mismo. Se va solo.
    */
    const [aviso, setAviso] = useState("");
    useEffect(() => {
        if (!aviso) return;
        const temporizador = setTimeout(() => setAviso(""), DURACION_AVISO_MS);
        return () => clearTimeout(temporizador);
    }, [aviso]);

    const vencida = cargaRapidaVencida(finDelEvento);
    const cerradas = !esAdministrador && cuentasCerradas(finDelEvento);
    // Solo se le explica a quien vería alguno de los dos botones
    const registra =
        ["gastos.crear", "rubros.ver", "proveedores.ver"].every(puede) ||
        ["ingresos.crear", "rubros.ver", "fuentes.ver"].every(puede);
    // Dentro de "Administrar Evento" los botones de carga están junto a cada tabla
    const registraAdentro =
        ["gastos.ver", "gastos.crear"].every(puede) || ["ingresos.ver", "ingresos.crear"].every(puede);

    const abrirModal = (modal: ModalRegistrar) => {
        setAviso("");
        setModalActivo(modal);
    };

    return (
        <div className="flex flex-col gap-2">
            {vencida && registra && (
                <p className="text-center text-xs text-gray-500">
                    {cerradas
                        ? "Cuentas cerradas: pasaron más de 3 meses del evento."
                        : `Pasó más de un mes del evento. ${registraAdentro ? "Cargá desde Administrar Evento." : "Pedile la carga a un responsable."}`}
                </p>
            )}
            {!vencida && <div className="flex gap-2">
                <SiPuede permiso={["gastos.crear", "rubros.ver", "proveedores.ver"]}>
                    <Btn variant="outline" size="sm" className="flex-1" onClick={() => abrirModal("nuevoGasto")}>
                        Registrar Gasto
                    </Btn>
                </SiPuede>
                <SiPuede permiso={["ingresos.crear", "rubros.ver", "fuentes.ver"]}>
                    <Btn variant="outline" size="sm" className="flex-1" onClick={() => abrirModal("nuevoIngreso")}>
                        Registrar Ingreso
                    </Btn>
                </SiPuede>
            </div>}
            {PERMISOS_ADMINISTRAR_EVENTO.some(puede) && (
                <LinkBtn variant="primary" size="sm" className="w-full" to={RUTAS.administracion.administrarEvento(idEvento)}>
                    Administrar Evento
                </LinkBtn>
            )}
            {aviso && <p role="status" className="text-center text-sm font-medium text-emerald-700">{aviso}</p>}

            <GastoModal
                isOpen={modalActivo === "nuevoGasto"}
                closeModal={cerrarModal}
                idEvento={idEvento}
                rubros={rubros}
                proveedores={proveedores}
                onSaved={() => setAviso("Gasto registrado")}
            />
            <IngresoModal
                isOpen={modalActivo === "nuevoIngreso"}
                closeModal={cerrarModal}
                idEvento={idEvento}
                rubros={rubros}
                fuentes={fuentes}
                onSaved={() => setAviso("Ingreso registrado")}
            />
        </div>
    );
};

export default AccionesCardEvento;
