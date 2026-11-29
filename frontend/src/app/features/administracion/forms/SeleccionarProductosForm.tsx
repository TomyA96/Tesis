import Formulario from "../../../ui/componentes/Formulario";
import Btn from "../../../ui/componentes/Btn";
import { useState, type FormEvent } from "react";
import { asignarProductosEvento, type Producto } from "../../../services/productosService";
import SelectorProductos from "../componentes/SelectorProductos";

type SeleccionarProductosFormProps = {
    idEvento: number;
    // Catálogo completo de productos del sistema
    productos: Producto[];
    // Productos que el evento ya tiene asignados
    asignados: Producto[];
    onCancel: () => void;
    onSaved: () => void;
};

/*
    La lista de un evento. Se muestran los productos disponibles y, además, los
    que ya estaban asignados aunque hoy estén descontinuados, así se pueden
    destildar.
*/
const SeleccionarProductosForm = ({ idEvento, productos, asignados, onCancel, onSaved }: SeleccionarProductosFormProps) => {
    const idsAsignados = asignados.map((producto) => producto.id);
    const [seleccionados, setSeleccionados] = useState<number[]>(idsAsignados);
    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);

    const opciones = productos.filter(
        (producto) => producto.estado === "Disponible" || idsAsignados.includes(producto.id),
    );

    const onSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setError("");
        setGuardando(true);
        try {
            await asignarProductosEvento(idEvento, seleccionados);
            onSaved();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Error al guardar la lista de productos");
        } finally {
            setGuardando(false);
        }
    };

    // Sin productos para elegir no hay nada que armar
    if (opciones.length === 0) {
        return (
            <div className="w-[40rem] max-w-[calc(100vw-4rem)] px-6 py-10 text-center">
                <p className="text-base font-semibold text-red-600">
                    {productos.length === 0
                        ? "No existen productos cargados en el sistema"
                        : "No hay productos disponibles para asignar"}
                </p>
                <p className="mt-1 text-sm text-gray-500">
                    Cargá productos desde Administración → Productos para poder armar la lista del evento.
                </p>
                <Btn variant="cancel" type="button" className="mt-6" onClick={onCancel}>
                    Cerrar
                </Btn>
            </div>
        );
    }

    return (
        <Formulario className="w-[44rem] max-w-[calc(100vw-4rem)] gap-5" onSubmit={onSubmit}>
            <div className="flex items-baseline justify-between">
                <span className="text-sm font-medium text-gray-700">Productos que se venden en el evento</span>
                <span className="text-xs text-gray-500">{seleccionados.length} seleccionados</span>
            </div>

            <SelectorProductos productos={opciones} seleccionados={seleccionados} onChange={setSeleccionados} />

            {error && <p className="text-sm text-red-500">{error}</p>}

            <div className="grid grid-cols-2 gap-4 border-t border-gray-200 pt-4">
                <Btn type="submit" disabled={guardando}>
                    {guardando ? "Guardando..." : "Guardar Lista"}
                </Btn>
                <Btn variant="cancel" type="button" onClick={onCancel}>
                    Cancelar
                </Btn>
            </div>
        </Formulario>
    );
};

export default SeleccionarProductosForm;
