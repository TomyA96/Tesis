import Btn from "./Btn";

type PaginacionProps = {
    pagina: number;
    porPagina: number;
    total: number;
    onCambiar: (pagina: number) => void;
};

/*
    "Mostrando 26–50 de 137" con Anterior / Siguiente. Para listas que el
    backend devuelve de a páginas (no tiene sentido traer miles de filas).
    No se muestra si todo entra en una página.
*/
const Paginacion = ({ pagina, porPagina, total, onCambiar }: PaginacionProps) => {
    const paginas = Math.max(1, Math.ceil(total / porPagina));
    if (paginas <= 1) return null;

    const desde = (pagina - 1) * porPagina + 1;
    const hasta = Math.min(pagina * porPagina, total);

    return (
        <div className="flex items-center justify-between gap-4 border-t border-gray-100 px-6 py-3 text-sm text-gray-600">
            <span>
                Mostrando {desde}–{hasta} de {total}
            </span>
            <div className="flex items-center gap-2">
                <Btn variant="outline" size="sm" disabled={pagina <= 1} onClick={() => onCambiar(pagina - 1)}>
                    Anterior
                </Btn>
                <span>
                    Página {pagina} de {paginas}
                </span>
                <Btn variant="outline" size="sm" disabled={pagina >= paginas} onClick={() => onCambiar(pagina + 1)}>
                    Siguiente
                </Btn>
            </div>
        </div>
    );
};

export default Paginacion;
