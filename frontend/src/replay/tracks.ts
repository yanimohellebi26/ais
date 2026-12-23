/**
 * Relecture d'une journée AIS dans le navigateur : décodage de demo/replay.json et position de chaque
 * navire à une heure donnée. Le fichier est construit par docs/demo/build_replay.py.
 */

/** Au-delà de ce silence (secondes), rien n'est interpolé : le navire quitte la carte. */
export const MAX_GAP = 12 * 60;

export const DAY_SECONDS = 86400;

/** En dessous de cette vitesse (nœuds), un navire est compté à l'arrêt. */
export const UNDER_WAY_KNOTS = 1;

export interface Track {
    vesselId: number;
    /** secondes depuis minuit UTC, croissantes */
    t: number[];
    lon: number[];
    lat: number[];
    /** nœuds, null si non transmis */
    sog: (number | null)[];
    /** degrés, null si non transmis */
    cog: (number | null)[];
    heading: (number | null)[];
    /** entre le message i et le suivant, le navire a émis sans bouger (messages intermédiaires retirés) */
    held: boolean[];
}

export interface ReplayMeta {
    source: string;
    t0: number;
    maxGap: number;
    holdMeters: number;
    messages: number;
    dropped: number;
    points: number;
    vessels: number;
}

export interface ReplayBundle {
    meta: ReplayMeta;
    vessels: [number, number[]][];
}

export interface Replay {
    meta: ReplayMeta;
    tracks: Track[];
    byVessel: Map<number, Track>;
}

const FIELDS = 7;

export function decodeReplay(bundle: ReplayBundle): Replay {
    const tracks = bundle.vessels.map(([vesselId, flat]) => {
        const track: Track = { vesselId, t: [], lon: [], lat: [], sog: [], cog: [], heading: [], held: [] };
        let t = 0, x = 0, y = 0;
        for (let i = 0; i < flat.length; i += FIELDS) {
            t += flat[i];
            x += flat[i + 1];
            y += flat[i + 2];
            track.t.push(t);
            track.lon.push(x / 1e5);
            track.lat.push(y / 1e5);
            track.sog.push(flat[i + 3] < 0 ? null : flat[i + 3] / 10);
            track.cog.push(flat[i + 4] < 0 ? null : flat[i + 4] / 10);
            track.heading.push(flat[i + 5] < 0 ? null : flat[i + 5]);
            track.held.push(flat[i + 6] === 1);
        }
        return track;
    });
    return { meta: bundle.meta, tracks, byVessel: new Map(tracks.map((k) => [k.vesselId, k])) };
}

/** Indice du dernier message reçu à l'heure t ou avant, -1 s'il n'y en a pas. */
export function lastMessageIndex(track: Track, t: number): number {
    let lo = 0, hi = track.t.length;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (track.t[mid] <= t) lo = mid + 1;
        else hi = mid;
    }
    return lo - 1;
}

/** Vrai si les messages i et i + 1 se suivent d'assez près pour relier leurs positions. */
export function linked(track: Track, i: number): boolean {
    return i >= 0 && i + 1 < track.t.length && (track.held[i] || track.t[i + 1] - track.t[i] <= MAX_GAP);
}

export interface ShipState {
    vesselId: number;
    lon: number;
    lat: number;
    /** direction du symbole : cap de l'étrave s'il est transmis, sinon route suivie */
    bearing: number;
    underWay: boolean;
}

/**
 * Position d'un navire à l'heure t : interpolée entre deux messages proches, null pendant un trou de
 * réception, avant le premier message et après le dernier.
 */
export function shipAt(track: Track, t: number): ShipState | null {
    const i = lastMessageIndex(track, t);
    if (i < 0) return null;
    const exact = track.t[i] === t;
    if (!exact && !linked(track, i)) return null;
    let lon = track.lon[i], lat = track.lat[i];
    if (!exact) {
        const f = (t - track.t[i]) / (track.t[i + 1] - track.t[i]);
        lon += (track.lon[i + 1] - lon) * f;
        lat += (track.lat[i + 1] - lat) * f;
    }
    return {
        vesselId: track.vesselId,
        lon,
        lat,
        bearing: track.heading[i] ?? track.cog[i] ?? 0,
        underWay: !track.held[i] && (track.sog[i] ?? 0) >= UNDER_WAY_KNOTS,
    };
}

/** Navires qui émettent à l'heure t. */
export function shipsAt(replay: Replay, t: number): ShipState[] {
    const out: ShipState[] = [];
    for (const track of replay.tracks) {
        const s = shipAt(track, t);
        if (s) out.push(s);
    }
    return out;
}

/** Route parcourue entre deux heures, coupée à chaque trou de réception. */
export function pathBetween(track: Track, from: number, to: number): [number, number][][] {
    const lines: [number, number][][] = [];
    let line: [number, number][] = [];
    const close = () => {
        if (line.length > 1) lines.push(line);
        line = [];
    };
    const start = shipAt(track, from);
    if (start) line.push([start.lon, start.lat]);
    for (let i = lastMessageIndex(track, from) + 1; i < track.t.length && track.t[i] <= to; i++) {
        if (line.length && !linked(track, i - 1)) close();
        line.push([track.lon[i], track.lat[i]]);
    }
    const end = shipAt(track, to);
    if (end) line.push([end.lon, end.lat]);
    close();
    return lines;
}

export function formatClock(t: number): string {
    const m = Math.floor(t / 60);
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

let replayPromise: Promise<Replay> | null = null;

export function loadReplay(): Promise<Replay> {
    if (!replayPromise) {
        replayPromise = fetch(`${import.meta.env.BASE_URL}demo/replay.json`)
            .then((r) => {
                if (!r.ok) throw new Error(`Replay unavailable (${r.status})`);
                return r.json() as Promise<ReplayBundle>;
            })
            .then(decodeReplay)
            .catch((e) => {
                replayPromise = null;
                throw e;
            });
    }
    return replayPromise;
}
