// El rechazo del backend cuando la pantalla mostraba un precio que ya no es el vigente
export const esCambioDePrecio = (mensaje: string) => mensaje.startsWith("El precio cambió");

// El total que muestra la pantalla, a centavos (sumando decimales aparecen restos como 0.30000000000000004)
export const aCentavos = (importe: number) => Math.round(importe * 100) / 100;
