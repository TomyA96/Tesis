/*
    Límites para las fechas de una jornada. Sin ellos un año mal tipeado
    (20266 en vez de 2026) se guardaba, y una fecha así dejaba sin funcionar
    a Informes entero. También frenan una jornada de varios días cargada como
    una sola: cada día es una jornada.
*/
export const ANIOS_MAXIMOS = 5; // con cuánta anticipación se puede cargar
export const HORAS_MAXIMAS = 72; // cuánto puede durar una jornada (un margen amplio: lo normal son unas horas)

const HORA_EN_MS = 60 * 60 * 1000;

// Qué tienen de inaceptable las fechas; null si están bien
export const problemaDeFechas = (inicio: Date, fin: Date, ahora: Date = new Date()): string | null => {
    const tope = new Date(ahora);
    tope.setFullYear(tope.getFullYear() + ANIOS_MAXIMOS);
    if (inicio > tope) {
        return `La fecha de inicio no puede ser a más de ${ANIOS_MAXIMOS} años`;
    }
    if (fin.getTime() - inicio.getTime() > HORAS_MAXIMAS * HORA_EN_MS) {
        return `Una jornada no puede durar más de ${HORAS_MAXIMAS} horas: si son varios días, cargá una jornada por día`;
    }
    return null;
};
