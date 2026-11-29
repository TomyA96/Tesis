import { useState } from "react";
import Modal from "../../../ui/componentes/Modal";
import Select from "../../../ui/componentes/Select";
import Btn from "../../../ui/componentes/Btn";
import { formatPrecio } from "../../../utils/formatoPrecio";
import { registrarDevolucionDePago, type OrdenOnline } from "../../../services/ventasService";
import { nombreMedioDevolucion, type MedioDevolucion } from "../../../services/reembolsosService";

type DevolucionPagoModalProps = {
    orden: OrdenOnline;
    onCerrar: () => void;
    onRegistrada: (aviso: string) => void;
};

/*
    Registrar que se devolvió un pago que no dio entradas. La plata se
    devuelve por fuera (Mercado Pago, efectivo o transferencia): acá queda
    anotado cómo, y la orden deja de figurar "a devolver".
*/
const DevolucionPagoModal = ({ orden, onCerrar, onRegistrada }: DevolucionPagoModalProps) => {
    const [medio, setMedio] = useState<MedioDevolucion | "">("");
    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);

    const guardar = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!medio) {
            setError("Elegí cómo se devolvió la plata");
            return;
        }
        setGuardando(true);
        setError("");
        try {
            await registrarDevolucionDePago(orden.id, medio);
            onRegistrada(`Quedó registrada la devolución del pago de la orden #${orden.id}`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo registrar la devolución");
        } finally {
            setGuardando(false);
        }
    };

    return (
        <Modal isOpen closeModal={onCerrar} title={`Registrar devolución · Orden #${orden.id}`} maxWidth="32rem">
            <form onSubmit={guardar} className="flex flex-col gap-4">
                <p className="text-sm text-gray-600">
                    {orden.cliente?.nombre} · {orden.cliente?.email} · compra de {formatPrecio(Number(orden.total))}
                </p>
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    {orden.pagoADevolverMotivo}. Devolvé primero la plata: esto solo la registra y no se puede deshacer.
                </p>
                <Select
                    label="Cómo se devolvió"
                    name="medio"
                    value={medio}
                    onChange={(e) => {
                        setMedio(e.target.value as MedioDevolucion | "");
                        setError("");
                    }}
                    opciones={[
                        { value: "", label: "Elegí una opción" },
                        ...Object.entries(nombreMedioDevolucion).map(([value, label]) => ({ value, label })),
                    ]}
                />
                {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                <div className="flex justify-end gap-2">
                    <Btn type="button" variant="outline" onClick={onCerrar} disabled={guardando}>
                        Cancelar
                    </Btn>
                    <Btn type="submit" disabled={guardando}>
                        {guardando ? "Registrando…" : "Registrar devolución"}
                    </Btn>
                </div>
            </form>
        </Modal>
    );
};

export default DevolucionPagoModal;
