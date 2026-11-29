import { useEffect, useRef, useState } from "react";
import QrScanner from "qr-scanner";
import { CameraOff } from "lucide-react";
import Btn from "../../../ui/componentes/Btn";

type LectorQrProps = {
    // Se llama por cada imagen en la que se reconoce un QR: el mismo código llega muchas veces seguidas
    onLectura: (codigo: string) => void;
};

// El navegador solo presta la cámara a páginas seguras (HTTPS, o localhost en la misma máquina)
const motivoSinCamara = () =>
    window.isSecureContext
        ? "No se pudo usar la cámara. Revisá que esté conectada, que ninguna otra aplicación la esté usando y que el navegador tenga permiso."
        : "La cámara solo funciona con una conexión segura (HTTPS). Entrá al sistema con una dirección que empiece con https://";

/*
    La cámara leyendo códigos QR (librería qr-scanner). En un celular usa la
    cámara de atrás; si no hay, la que tenga el equipo. La lectura es
    automática: no hay que tocar nada.
*/
const LectorQr = ({ onLectura }: LectorQrProps) => {
    const contenedor = useRef<HTMLDivElement>(null);
    const [error, setError] = useState("");
    // Cambia al reintentar, para volver a pedir la cámara
    const [intento, setIntento] = useState(0);

    // La última función recibida: así la cámara no se reinicia en cada dibujado de la pantalla
    const avisar = useRef(onLectura);
    useEffect(() => {
        avisar.current = onLectura;
    });

    useEffect(() => {
        const caja = contenedor.current;
        if (!caja) return;
        // Un video nuevo por cada arranque: el lector anterior no puede interferir con este
        const video = document.createElement("video");
        video.className = "h-full w-full object-cover";
        video.muted = true;
        video.playsInline = true;
        caja.appendChild(video);

        let activo = true;
        const lector = new QrScanner(video, (lectura) => avisar.current(lectura.data), {
            returnDetailedScanResult: true,
            preferredCamera: "environment",
            highlightScanRegion: true,
            maxScansPerSecond: 8,
        });
        lector.start().catch(() => {
            if (activo) setError(motivoSinCamara());
        });

        return () => {
            activo = false;
            lector.destroy();
            // Se lleva también el recuadro que la librería dibuja junto al video
            caja.replaceChildren();
        };
    }, [intento]);

    return (
        <div className="relative h-72 overflow-hidden rounded-2xl bg-black sm:h-96">
            <div ref={contenedor} aria-label="Cámara para leer el código QR" className="relative h-full w-full" />
            {error && (
                <div className="tema-fijo absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900 p-6 text-center">
                    <CameraOff className="h-10 w-10 text-slate-400" />
                    <p role="alert" className="max-w-sm text-sm text-slate-200">{error}</p>
                    <Btn
                        size="sm"
                        onClick={() => {
                            setError("");
                            setIntento((n) => n + 1);
                        }}
                    >
                        Reintentar
                    </Btn>
                </div>
            )}
        </div>
    );
};

export default LectorQr;
