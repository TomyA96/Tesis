import { useState } from "react";
import Modal from "../../../ui/componentes/Modal";
import Input from "../../../ui/componentes/Input";
import Btn from "../../../ui/componentes/Btn";
import { reenviarEntradas, type OrdenOnline } from "../../../services/ventasService";

type ReenviarEntradasModalProps = {
    orden: OrdenOnline;
    onCerrar: () => void;
    onReenviadas: (aviso: string) => void;
};

/*
    Reenviar las entradas de una orden (al cliente no le llegó el mail, o
    escribió mal su email). Arranca con el email de la compra: si se cambia,
    se mandan al nuevo y queda corregido en esa compra (las otras del mismo
    cliente no cambian). Van los mismos QR del primer mail: el código de cada
    ticket no cambia.
*/
const ReenviarEntradasModal = ({ orden, onCerrar, onReenviadas }: ReenviarEntradasModalProps) => {
    const emailActual = orden.cliente?.email ?? "";
    const [email, setEmail] = useState(emailActual);
    const [error, setError] = useState("");
    const [enviando, setEnviando] = useState(false);

    const cambiaEmail = email.trim().toLowerCase() !== emailActual;

    const enviar = async (e: React.FormEvent) => {
        e.preventDefault();
        setEnviando(true);
        setError("");
        try {
            const r = await reenviarEntradas(orden.id, cambiaEmail ? email.trim() : undefined);
            onReenviadas(
                r.emailCorregido
                    ? `Entradas de la orden #${orden.id} reenviadas a ${r.email} (se corrigió el email de la compra)`
                    : `Entradas de la orden #${orden.id} reenviadas a ${r.email}`,
            );
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudieron reenviar las entradas");
        } finally {
            setEnviando(false);
        }
    };

    return (
        <Modal isOpen closeModal={onCerrar} title={`Reenviar entradas · Orden #${orden.id}`} maxWidth="32rem">
            <form onSubmit={enviar} className="flex flex-col gap-4">
                <p className="text-sm text-gray-600">
                    {orden.cliente?.nombre} · {orden.cantidad} {orden.cantidad === 1 ? "entrada" : "entradas"}. Se manda el mismo QR
                    que en el primer mail.
                </p>
                <Input
                    name="email"
                    label="Email de la compra"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                />
                {cambiaEmail && (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                        Se va a corregir el email de esta compra (antes {emailActual}). Si el email anterior era de otra persona, ella
                        ya tiene una copia de los QR.
                    </p>
                )}
                {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                <div className="flex justify-end gap-2">
                    <Btn type="button" variant="outline" onClick={onCerrar} disabled={enviando}>
                        Cancelar
                    </Btn>
                    <Btn type="submit" disabled={enviando}>
                        {enviando ? "Enviando…" : "Reenviar"}
                    </Btn>
                </div>
            </form>
        </Modal>
    );
};

export default ReenviarEntradasModal;
