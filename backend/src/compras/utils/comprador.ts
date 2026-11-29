/*
    El email de una compra es el que se escribió al hacerla (queda guardado en
    la orden). El del cliente es el de su última compra: como se puede comprar
    sin iniciar sesión, otra persona podría cambiarlo comprando con el mismo
    DNI, y las entradas y los avisos de las compras anteriores se irían a ella.

    Por eso todo lo que manda o muestra el email de una compra pasa por acá.
    El del cliente queda solo de respaldo, para una orden sin el dato.
*/
type CompraConEmail = { emailComprador: string | null; cliente: { email: string } | null };

export const emailDeLaCompra = (orden: CompraConEmail) => orden.emailComprador ?? orden.cliente?.email ?? null;

// Los datos del cliente con el email de esa compra (null si la orden no tiene cliente)
export const compradorDeLaCompra = <C extends { email: string }>(orden: { emailComprador: string | null; cliente: C | null } | null) =>
    orden?.cliente ? { ...orden.cliente, email: orden.emailComprador ?? orden.cliente.email } : null;
