import { formatPrecio } from "../../../utils/formatoPrecio";

type ResumenOrdenItemProps = {
  producto: string;
  cantidad: number;
  precioUnitario: number;
};

// Un renglón de la venta en curso: el total se calcula acá, con el precio del catálogo
const ResumenOrdenItem = ({ producto, cantidad, precioUnitario }: ResumenOrdenItemProps) => {
  return (
    // En el celular va en dos líneas: el nombre, y debajo "cantidad × precio" con el total
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 sm:grid sm:grid-cols-[1.3fr_48px_88px_88px]">
      <p className="w-full text-sm font-semibold text-slate-800 sm:w-auto">{producto}</p>
      <span className="hidden text-center text-sm font-semibold text-slate-700 sm:block">{cantidad}</span>
      <span className="text-sm text-slate-500 sm:text-right">
        <span className="sm:hidden">{cantidad} × </span>
        {formatPrecio(precioUnitario)}
      </span>
      <span className="text-right text-sm font-semibold text-slate-900">{formatPrecio(precioUnitario * cantidad)}</span>
    </div>
  );
};

export default ResumenOrdenItem;
