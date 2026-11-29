/*
    Qué imagen es un archivo, mirando su contenido y no su nombre ni lo que
    declara quien lo manda (las dos cosas se inventan fácil).

    Cada formato empieza siempre con los mismos bytes (su "firma"):
    - JPG:  FF D8 FF
    - PNG:  89 50 4E 47 0D 0A 1A 0A   (los del medio se leen "PNG")
    - WEBP: "RIFF", cuatro bytes con el tamaño y "WEBP"

    La firma no asegura que la imagen esté entera ni que no traiga otra cosa
    detrás: solo descarta lo que no es una imagen. Lo que impide que un
    archivo se ejecute en el navegador es que se guarda con la extensión que
    sale de acá (y se sirve como imagen) y la cabecera nosniff (ver main.ts).
*/
export type ExtensionDeImagen = 'jpg' | 'png' | 'webp';

const FIRMA_JPG = Buffer.from([0xff, 0xd8, 0xff]);
const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// La extensión que corresponde al contenido; null si no es una imagen admitida
export const extensionDeImagen = (contenido: Buffer): ExtensionDeImagen | null => {
    if (contenido.subarray(0, FIRMA_JPG.length).equals(FIRMA_JPG)) return 'jpg';
    if (contenido.subarray(0, FIRMA_PNG.length).equals(FIRMA_PNG)) return 'png';
    if (contenido.toString('latin1', 0, 4) === 'RIFF' && contenido.toString('latin1', 8, 12) === 'WEBP') return 'webp';
    return null;
};
