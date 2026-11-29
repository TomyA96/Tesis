/*
    Transformaciones para los DTOs (con @Transform de class-transformer): se
    aplican ANTES de validar. Si el valor no es texto lo dejan igual, para que
    la regla de tipo (IsString, IsEmail...) sea la que lo rechace.
*/

/*
    Caracteres que no se ven pero cuentan como distintos: el espacio de ancho
    cero, la marca de dirección, el guion "suave"... Suelen venir pegados
    desde una página o un PDF: "Kiosco" con uno de estos en el medio se ve
    igual a "Kiosco" y esquivaba el control de repetidos.

    Se arman con los códigos de cada carácter (String.fromCharCode) porque
    escritos tal cual no se verían en el código.
*/
const caracteres = (...codigos: number[]) => String.fromCharCode(...codigos);
const rango = (desde: number, hasta: number) =>
    caracteres(...Array.from({ length: hasta - desde + 1 }, (_, k) => desde + k));

// Guion suave (00AD), ancho cero y marcas de dirección (200B-200F), unión de palabras (2060), marca de orden (FEFF)
const INVISIBLES = new RegExp(`[${caracteres(0x00ad, 0x2060, 0xfeff)}${rango(0x200b, 0x200f)}]`, 'g');
// Espacios de una línea: el común, el tab, el duro (00A0) y los tipográficos (2000-200A, 202F, 205F, 3000). Los saltos de línea se respetan
const ESPACIOS = new RegExp(`[ ${caracteres(0x09, 0x00a0, 0x202f, 0x205f, 0x3000)}${rango(0x2000, 0x200a)}]+`, 'g');

// Sin invisibles, sin espacios repetidos ("Kiosco   Centro" pasa a "Kiosco Centro") y sin espacios en los extremos
export const normalizarEspacios = (texto: string) => texto.replace(INVISIBLES, '').replace(ESPACIOS, ' ').trim();

/*
    Para los DTOs: "   " queda vacío y "  ab  " queda "ab", así las reglas de
    largo miden lo real. Además se sacan los invisibles y los espacios
    repetidos del medio (ver normalizarEspacios).
*/
export const limpiarTexto = ({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizarEspacios(value) : value;

// Un teléfono con solo espacios es lo mismo que no cargarlo (queda null y no pasa por las reglas)
export const limpiarTelefono = ({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizarEspacios(value) || null : value;

// Email sin espacios y en minúsculas: "AUDIO@x.com" y "audio@x.com" son el mismo
export const normalizarEmail = ({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value;

/*
    Clave para comparar nombres: sin espacios en los extremos ni repetidos,
    sin invisibles, sin mayúsculas y sin tildes, así "Choripán", "choripan"
    y "CHORIPAN" son el mismo producto. La ñ se respeta: "Piña" y "Pina" son
    palabras distintas. (Los espacios se normalizan también acá por los
    nombres que se guardaron antes de esta regla.)

    Cómo funciona: normalize('NFD') separa cada letra de su tilde
    ("á" pasa a ser "a" + una tilde suelta) y el replace borra esas
    tildes sueltas, salvo la virgulilla que va después de una n (la ñ).
    Al final normalize('NFC') vuelve a juntar la ñ en una sola letra.
*/
export const claveDeComparacion = (texto: string) =>
    normalizarEspacios(texto)
        .replace(/\s+/g, ' ')
        .toLowerCase()
        .normalize('NFD')
        .replace(/(?<!n)\u0303|[\u0300-\u0302\u0304-\u036f]/g, '')
        .normalize('NFC');

export const mismoNombre = (a: string, b: string) => claveDeComparacion(a) === claveDeComparacion(b);
