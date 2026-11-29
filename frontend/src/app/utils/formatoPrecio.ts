const formatoPrecio = new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS"
});

export const formatPrecio = (value: number) => {
    return formatoPrecio.format(value);
};

const formatoPesosEnteros = new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0
});

// "$ 6.000" si es un monto redondo; "$ 800,50" si tiene centavos (redondearlo mostraría otro monto)
export const formatPesos = (value: number) => {
    const conCentavos = Math.round(value * 100) % 100 !== 0;
    return (conCentavos ? formatoPrecio : formatoPesosEnteros).format(value);
};

// Las entradas pueden ser gratuitas (precio 0): en vez de "$ 0" se muestra "Gratis".
export const formatPrecioEntrada = (value: number) => {
    return value === 0 ? "Gratis" : formatPesos(value);
};
