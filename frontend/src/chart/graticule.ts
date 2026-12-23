/** Pas et libellés de l'échelle graduée du cadre. Une minute de latitude vaut un mille marin. */

/** Pas possibles, en minutes d'arc : de 10° à 1'. */
const STEPS = [600, 300, 120, 60, 30, 20, 10, 5, 2, 1];

/** Plus petit pas dont chaque segment garde au moins `minPx` pixels. */
export function stepMinutes(pixelsPerDegree: number, minPx: number): number {
    let best = STEPS[0];
    for (const s of STEPS) if ((s / 60) * pixelsPerDegree >= minPx) best = s;
    return best;
}

export function formatDegrees(minutes: number, positive: string, negative: string): string {
    let m = Math.round(minutes);
    // La carte se répète au-delà de 180° : 190°E s'écrit 170°W.
    if (positive === "E") m = ((((m + 10800) % 21600) + 21600) % 21600) - 10800;
    const side = m === 0 ? "" : m > 0 ? positive : negative;
    const abs = Math.abs(m);
    const rest = abs % 60;
    return `${Math.floor(abs / 60)}°${rest ? `${String(rest).padStart(2, "0")}′` : ""}${side}`;
}

/** 40°42.8′N 074°00.4′W, comme sur un journal de bord. */
export function formatPosition(lat: number, lon: number): string {
    const part = (v: number, width: number, pos: string, neg: string) => {
        const tenths = Math.round(Math.abs(v) * 600);
        const deg = Math.floor(tenths / 600);
        const min = ((tenths % 600) / 10).toFixed(1).padStart(4, "0");
        return `${String(deg).padStart(width, "0")}°${min}′${v >= 0 ? pos : neg}`;
    };
    return `${part(lat, 2, "N", "S")} ${part(lon, 3, "E", "W")}`;
}
