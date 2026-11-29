import { useEffect, useState } from "react";
import Btn from "../../../ui/componentes/Btn";
import Modal from "../../../ui/componentes/Modal";
import AgregarProductosAEventosForm from "../forms/AgregarProductosAEventosForm";
import { getProductos, type Producto, type ResultadoAgregarProductos } from "../../../services/productosService";
import type { Evento } from "../../../services/eventosService";

type AgregarProductosAEventosProps = {
    // Los eventos que ya cargó la página; acá se usan los activos
    eventos: Evento[];
    onAgregados: (mensaje: string) => void;
};

// «Se agregaron productos a 2 eventos. 1 ya los tenía.»
const resumen = ({ eventosModificados, eventosSinCambios }: ResultadoAgregarProductos) => {
    if (eventosModificados === 0) return "Los eventos elegidos ya tenían esos productos: no se cambió nada.";
    const agregados = `Se agregaron productos a ${eventosModificados} ${eventosModificados === 1 ? "evento" : "eventos"}.`;
    if (eventosSinCambios === 0) return agregados;
    return `${agregados} ${eventosSinCambios} ya ${eventosSinCambios === 1 ? "los tenía" : "los tenían"}.`;
};

/*
    El botón del inicio de Administración y su ventana: asigna productos a
    varios eventos activos sin entrar a cada uno. Quien lo usa tiene que poder
    ver los productos y armar listas (lo decide la página).
*/
const AgregarProductosAEventos = ({ eventos, onAgregados }: AgregarProductosAEventosProps) => {
    const [abierto, setAbierto] = useState(false);
    // null: todavía no llegaron
    const [productos, setProductos] = useState<Producto[] | null>(null);
    const [error, setError] = useState("");

    // Se piden al abrir la ventana: así están al día aunque se haya creado uno recién
    useEffect(() => {
        if (!abierto) return;
        getProductos()
            .then((respuesta) => {
                setProductos(respuesta);
                setError("");
            })
            .catch(() => setError("No se pudieron cargar los productos"));
    }, [abierto]);

    const cerrar = () => setAbierto(false);

    return (
        <>
            <Btn
                variant="outline"
                size="sm"
                onClick={() => {
                    onAgregados("");
                    setAbierto(true);
                }}
            >
                Asignar productos a eventos
            </Btn>
            <Modal isOpen={abierto} closeModal={cerrar} title="Asignar productos a eventos">
                {error ? (
                    <p role="alert" className="px-6 py-4 text-sm text-red-600">{error}</p>
                ) : productos === null ? (
                    <p className="px-6 py-4 text-sm text-gray-500">Cargando…</p>
                ) : (
                    <AgregarProductosAEventosForm
                        eventos={eventos.filter((evento) => evento.estado === "Activo")}
                        productos={productos}
                        onCancel={cerrar}
                        onSaved={(resultado) => {
                            cerrar();
                            onAgregados(resumen(resultado));
                        }}
                    />
                )}
            </Modal>
        </>
    );
};

export default AgregarProductosAEventos;
