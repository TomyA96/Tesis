// Topes de una compra online (las ventas en la puerta no los usan)

// Entradas por jornada en una misma compra, sumando todos sus lotes. La pantalla repite este número (publico/compra.ts)
export const MAX_POR_JORNADA = 4;
export const TOPE_POR_JORNADA = `Se pueden comprar hasta ${MAX_POR_JORNADA} entradas por fecha en cada compra`;

// Entradas gratuitas que puede llevar un comprador (mismo DNI o email) en un evento, sumando todas sus compras
export const MAX_GRATIS_POR_COMPRADOR = 10;
