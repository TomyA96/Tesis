/*
    Para los buscadores por nombre, con la misma regla que usa el servidor
    para detectar repetidos (backend/src/utils/texto.ts, claveDeComparacion):
    sin mayúsculas, sin tildes y sin espacios repetidos, así "choripan"
    encuentra "Choripán". La ñ se respeta: "Piña" y "Pina" son distintas.

    normalize("NFD") separa cada letra de su tilde ("á" pasa a ser "a" + una
    tilde suelta) y el replace borra esas tildes sueltas, salvo la virgulilla
    (\u0303) que va después de una n, que es la ñ. normalize("NFC") la vuelve
    a juntar en una sola letra.
*/
export const paraBuscar = (texto: string) =>
    texto
        .trim()
        .replace(/\s+/g, " ")
        .toLowerCase()
        .normalize("NFD")
        .replace(/(?<!n)\u0303|[\u0300-\u0302\u0304-\u036f]/g, "")
        .normalize("NFC");

// ¿Aparece lo buscado dentro del texto? Con la búsqueda vacía, siempre
export const contiene = (texto: string, busqueda: string) => paraBuscar(texto).includes(paraBuscar(busqueda));
