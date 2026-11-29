import Formulario from "../../../ui/componentes/Formulario";
import Input from "../../../ui/componentes/Input";
import Btn from "../../../ui/componentes/Btn";
import { useState } from "react";
import { reprogramarJornada, type Jornada } from "../../../services/jornadasService";
import { fechaAInputs, combinarFechaHora, calcularDuracionHoras, sumarDuracion } from "../utils/fechaHora";

type ReprogramarFormProps = {
    jornada: Jornada;
    onReprogramado: (jornada: Jornada) => void;
    onCancel: () => void;
};

/*
    Maneja su propia llamada a la API y su propio error (mostrado dentro del
    modal): si el backend rechaza la fecha nueva (por ejemplo, porque se pisa
    con otra jornada), el usuario puede corregirla y reintentar sin perder lo
    que ya cargó.
*/
const ReprogramarForm = ({ jornada, onReprogramado, onCancel }: ReprogramarFormProps) => {
    const inicioActual = new Date(jornada.fechaHoraInicio);
    const finActual = new Date(jornada.fechaHoraFin);
    const { fecha: fechaInicial, hora: horaInicial } = fechaAInputs(inicioActual);

    // Precargado con la fecha actual: si no hace falta cambiarla, el usuario
    // puede confirmar tal cual viene (ver la charla sobre por qué esto alcanza
    // para "reactivar sin cambios" sin necesitar una acción aparte).
    const [fecha, setFecha] = useState(fechaInicial);
    const [hora, setHora] = useState(horaInicial);
    const [duracion, setDuracion] = useState(calcularDuracionHoras(inicioActual, finActual));
    const [error, setError] = useState("");

    const onSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");

        const fechaHoraInicio = combinarFechaHora(fecha, hora);

        if (new Date() >= fechaHoraInicio) {
            setError("La nueva fecha de inicio no puede ser en el pasado");
            return;
        }
        if (Number(duracion) <= 0) {
            setError("Introduzca una duración válida");
            return;
        }

        const fechaHoraFin = sumarDuracion(fechaHoraInicio, Number(duracion));

        try {
            onReprogramado(await reprogramarJornada(jornada.id, { fechaHoraInicio, fechaHoraFin }));
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo reprogramar la jornada");
        }
    };

    return (
        <Formulario onSubmit={onSubmit} className="p-6 min-w-[min(480px,calc(100vw-4rem))]">
            <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-gray-700">Nueva fecha de la jornada</span>
                <div className="grid gap-3 sm:grid-cols-3">
                    <Input
                        label="Fecha"
                        name="fecha"
                        type="date"
                        required
                        value={fecha}
                        onChange={(e) => setFecha(e.target.value)}
                    />
                    <Input
                        label="Hora"
                        name="hora"
                        type="time"
                        required
                        value={hora}
                        onChange={(e) => setHora(e.target.value)}
                    />
                    <Input
                        label="Duración (horas)"
                        name="duracion"
                        type="number"
                        min={0.5}
                        step={0.5}
                        required
                        value={duracion}
                        onChange={(e) => setDuracion(e.target.value)}
                    />
                </div>
            </div>

            {error && <span className="text-sm text-red-600">{error}</span>}

            <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
                <Btn variant="cancel" type="button" onClick={onCancel}>
                    Cancelar
                </Btn>
                <Btn type="submit">Reprogramar</Btn>
            </div>
        </Formulario>
    );
};

export default ReprogramarForm;
