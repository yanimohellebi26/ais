import type { Map as MapLibreMap } from "maplibre-gl";

export const SHIP_ICON = "ship";

/**
 * Symbole AIS d'un navire en route : un triangle effilé, pointe vers l'avant. Fourni en champ de distance
 * signée, pour que MapLibre le colore et lui donne un liseré blanc sur la terre comme sur l'eau.
 */
export function addShipIcon(map: MapLibreMap) {
    if (map.hasImage(SHIP_ICON)) return;
    const size = 48, radius = 8, cutoff = 0.25;
    // Sommets dans le sens horaire : pointe, arrière droit, creux de la poupe, arrière gauche.
    const pts = [[24, 6], [34, 40], [24, 34], [14, 40]];
    const data = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const px = x + 0.5, py = y + 0.5;
            let best = Infinity, inside = false;
            for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
                const [ax, ay] = pts[j], [bx, by] = pts[i];
                const dx = bx - ax, dy = by - ay;
                const f = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
                best = Math.min(best, Math.hypot(px - ax - f * dx, py - ay - f * dy));
                if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
            }
            const d = inside ? -best : best;
            data[(y * size + x) * 4 + 3] = Math.round(255 - 255 * (d / radius + cutoff));
        }
    }
    map.addImage(SHIP_ICON, { width: size, height: size, data }, { sdf: true, pixelRatio: 2 });
}
