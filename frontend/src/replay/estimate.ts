/**
 * Estimation à vitesse et cap constants, comparée aux messages réellement reçus ensuite. C'est la
 * référence à battre, pas le modèle LSTM-Transformer de notebooks/ : quand ses prédictions seront
 * disponibles (P3), elles s'ajouteront comme une deuxième entrée de `estimatesAt`.
 */
import { UNDER_WAY_KNOTS, lastMessageIndex, linked, shipAt, type Track } from "./tracks.ts";

export const HORIZONS = [10, 20, 30] as const;

/** Un message réel compte pour un horizon s'il est reçu à moins de 2 min 30 de l'heure visée. */
export const TOLERANCE = 150;

const EARTH = 6371000;
const KNOT = 1852 / 3600;
const RAD = Math.PI / 180;

export type LonLat = [number, number];

export function distanceMeters([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number {
    const a = Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 +
        Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
    return 2 * EARTH * Math.asin(Math.sqrt(a));
}

/** Point atteint en `seconds` à vitesse (nœuds) et cap (degrés) constants. */
export function deadReckon([lon, lat]: LonLat, sog: number, cog: number, seconds: number): LonLat {
    const d = (sog * KNOT * seconds) / EARTH;
    const la = lat * RAD, th = cog * RAD;
    const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(th));
    const lo2 = lon * RAD + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    return [lo2 / RAD, la2 / RAD];
}

export interface HorizonResult {
    minutes: number;
    /** position estimée à l'horizon */
    predicted: LonLat;
    /** message réel le plus proche de l'horizon, ou null s'il n'y en a pas à ± 2 min 30 */
    actual: { t: number; position: LonLat } | null;
    /** distance entre ce message et l'estimation calculée pour la même seconde, en mètres */
    errorM: number | null;
}

export interface Estimate {
    method: "constant";
    label: string;
    horizons: HorizonResult[];
}

export interface Origin {
    index: number;
    t: number;
    position: LonLat;
    sog: number;
    cog: number;
}

/** Message d'où part l'estimation, ou la raison pour laquelle il n'y en a pas. */
export function originAt(track: Track, t: number): Origin | "silent" | "stopped" {
    if (!shipAt(track, t)) return "silent";
    const index = lastMessageIndex(track, t);
    const sog = track.sog[index], cog = track.cog[index];
    if (track.held[index] || sog === null || cog === null || sog < UNDER_WAY_KNOTS) return "stopped";
    return { index, t: track.t[index], position: [track.lon[index], track.lat[index]], sog, cog };
}

/** Message réel le plus proche de l'heure visée, à ± TOLERANCE. */
export function messageNear(track: Track, target: number): { t: number; position: LonLat } | null {
    const i = lastMessageIndex(track, target);
    let best = -1;
    for (const j of [i, i + 1]) {
        if (j < 0 || j >= track.t.length || Math.abs(track.t[j] - target) > TOLERANCE) continue;
        if (best < 0 || Math.abs(track.t[j] - target) < Math.abs(track.t[best] - target)) best = j;
    }
    if (best >= 0) return { t: track.t[best], position: [track.lon[best], track.lat[best]] };
    // Navire arrêté entre-temps : il a émis sans bouger, ses messages intermédiaires sont résumés.
    if (i >= 0 && track.held[i] && linked(track, i)) {
        return { t: target, position: [track.lon[i], track.lat[i]] };
    }
    return null;
}

export function constantEstimate(track: Track, o: Origin): Estimate {
    return {
        method: "constant",
        label: "Constant speed and course",
        horizons: HORIZONS.map((minutes) => {
            const target = o.t + minutes * 60;
            const found = messageNear(track, target);
            return {
                minutes,
                predicted: deadReckon(o.position, o.sog, o.cog, minutes * 60),
                actual: found,
                errorM: found && distanceMeters(found.position, deadReckon(o.position, o.sog, o.cog, found.t - o.t)),
            };
        }),
    };
}

export function estimatesAt(track: Track, o: Origin): Estimate[] {
    return [constantEstimate(track, o)];
}

/**
 * Heure proche de `t` où le navire est en route et où les trois horizons ont un message réel ;
 * null si la journée n'en contient pas.
 */
export function nearestFullEstimate(track: Track, t: number): number | null {
    let best: number | null = null;
    for (let i = 0; i < track.t.length; i++) {
        if (best !== null && Math.abs(track.t[i] - t) >= Math.abs(best - t)) continue;
        const o = originAt(track, track.t[i]);
        if (typeof o === "string") continue;
        if (constantEstimate(track, o).horizons.every((h) => h.errorM !== null)) best = track.t[i];
    }
    return best;
}

export interface EstimateStats {
    /** messages de navires en route d'où part une estimation */
    origins: number;
    vessels: number;
    horizons: { minutes: number; n: number; medianM: number; p90M: number }[];
}

/**
 * Erreur sur tout l'échantillon : une estimation par message de navire en route. Les navires à l'arrêt
 * (moins d'un nœud) sont exclus : leur erreur presque nulle flatterait la médiane.
 */
export function sampleStats(tracks: Track[]): EstimateStats {
    const errors: number[][] = HORIZONS.map(() => []);
    const vessels = new Set<number>();
    let origins = 0;
    for (const track of tracks) {
        for (let i = 0; i < track.t.length; i++) {
            const sog = track.sog[i], cog = track.cog[i];
            if (track.held[i] || sog === null || cog === null || sog < UNDER_WAY_KNOTS) continue;
            origins++;
            vessels.add(track.vesselId);
            constantEstimate(track, { index: i, t: track.t[i], position: [track.lon[i], track.lat[i]], sog, cog })
                .horizons.forEach((h, k) => h.errorM !== null && errors[k].push(h.errorM));
        }
    }
    const quantile = (xs: number[], q: number) => Math.round(xs[Math.floor((xs.length - 1) * q)]);
    return {
        origins, vessels: vessels.size,
        horizons: HORIZONS.map((minutes, k) => {
            const xs = errors[k].sort((a, b) => a - b);
            return { minutes, n: xs.length, medianM: quantile(xs, 0.5), p90M: quantile(xs, 0.9) };
        }),
    };
}
