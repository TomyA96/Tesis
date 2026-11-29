
type ContFiltrosProps = {
    children: React.ReactNode;
}
const ContenedorFiltros = ({children}: ContFiltrosProps) => {
    return(
        // En un celular (max-sm) los grupos se apilan y cada campo ocupa todo el ancho, por encima de sus anchos mínimos
        <div className="flex overflow-x-auto justify-between gap-4 mb-4 -mt-2 w-full p-4 pt-0 max-sm:flex-col max-sm:[&>div]:flex-col max-sm:[&>div]:items-stretch max-sm:[&_input]:w-full max-sm:[&_input]:min-w-0 max-sm:[&_select]:w-full max-sm:[&_select]:min-w-0">
            {children}
        </div>
    );
};

export default ContenedorFiltros;