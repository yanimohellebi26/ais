/**
 * Moteur de la démo hors ligne : répond aux appels de l'API Spring Boot à partir du jeu de données
 * embarqué, en reprenant la logique des services et des requêtes SQL du backend.
 * Les tests (engine.test.ts) comparent ses réponses à celles de la vraie API sur les mêmes données.
 */
import type { DemoDataset, RawTrajectory, VesselDto } from "./dataset";

export interface DemoResponse {
    status: number;
    data: unknown;
}

export const READ_ONLY_MESSAGE = "Read-only demo: this action is disabled.";

const ok = (data: unknown): DemoResponse => ({ status: 200, data });
const noContent = (): DemoResponse => ({ status: 204, data: "" });
const fail = (status: number, message: string, path: string): DemoResponse => ({
    status,
    data: { statusCode: status, message, path, timestamp: new Date().toISOString() },
});

class HttpError extends Error {
    constructor(public status: number, message: string) {
        super(message);
    }
}
const badRequest = (message: string) => new HttpError(400, message);

// ---------------------------------------------------------------- outils

const DAY = 86400;

function iso(t: number): string {
    return new Date(t * 1000).toISOString().replace("Z", "+00:00");
}

function parseDay(s: string): number {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
    if (!m) throw badRequest(`Invalid date: ${s}`);
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 1000;
}

function todayStart(): number {
    const now = new Date();
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 1000;
}

function dayString(t: number): string {
    return new Date(t * 1000).toISOString().slice(0, 10);
}

/** Bornes [début du premier jour, fin du dernier jour] comme les services Java (atStartOfDay / 23:59:59). */
function dateRange(start?: string | null, end?: string | null): [number, number] {
    const s = start ? parseDay(start) : todayStart();
    const e = end ? parseDay(end) : s;
    if (e < s) throw badRequest("End date must be after or equal to start date");
    return [s, e + DAY - 1];
}

function num(q: URLSearchParams, key: string, required = true): number | undefined {
    const raw = q.get(key);
    if (raw === null || raw === "") {
        if (required) throw badRequest(`Required parameter '${key}' is not present.`);
        return undefined;
    }
    const v = Number(raw);
    if (Number.isNaN(v)) throw badRequest(`Invalid value for '${key}'`);
    return v;
}

function str(q: URLSearchParams, key: string): string | null {
    const v = q.get(key);
    return v === null || v === "" ? null : v;
}

const RAD = Math.PI / 180;

/** Distance du grand cercle (formule de haversine, R = 6371 km), comme PositionVesselService.haversine. */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const dLat = (lat2 - lat1) * RAD;
    const dLon = (lon2 - lon1) * RAD;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
    return 6371.0 * 2 * Math.asin(Math.sqrt(a));
}

/** Distance géodésique sur l'ellipsoïde WGS84 (Vincenty), comme ST_DWithin sur le type geography. */
export function geodesicMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const a = 6378137.0;
    const f = 1 / 298.257223563;
    const b = (1 - f) * a;
    const L = (lon2 - lon1) * RAD;
    const U1 = Math.atan((1 - f) * Math.tan(lat1 * RAD));
    const U2 = Math.atan((1 - f) * Math.tan(lat2 * RAD));
    const sinU1 = Math.sin(U1), cosU1 = Math.cos(U1), sinU2 = Math.sin(U2), cosU2 = Math.cos(U2);
    let lambda = L;
    for (let iter = 0; iter < 100; iter++) {
        const sinL = Math.sin(lambda), cosL = Math.cos(lambda);
        const sinSigma = Math.sqrt((cosU2 * sinL) ** 2 + (cosU1 * sinU2 - sinU1 * cosU2 * cosL) ** 2);
        if (sinSigma === 0) return 0;
        const cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosL;
        const sigma = Math.atan2(sinSigma, cosSigma);
        const sinAlpha = (cosU1 * cosU2 * sinL) / sinSigma;
        const cos2Alpha = 1 - sinAlpha * sinAlpha;
        const cos2SigmaM = cos2Alpha !== 0 ? cosSigma - (2 * sinU1 * sinU2) / cos2Alpha : 0;
        const C = (f / 16) * cos2Alpha * (4 + f * (4 - 3 * cos2Alpha));
        const prev = lambda;
        lambda = L + (1 - C) * f * sinAlpha *
            (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)));
        if (Math.abs(lambda - prev) < 1e-12) {
            const u2 = (cos2Alpha * (a * a - b * b)) / (b * b);
            const A = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
            const B = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
            const dSigma = B * sinSigma * (cos2SigmaM + (B / 4) * (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) -
                (B / 6) * cos2SigmaM * (-3 + 4 * sinSigma * sinSigma) * (-3 + 4 * cos2SigmaM * cos2SigmaM)));
            return b * A * (sigma - dSigma);
        }
    }
    return haversineKm(lat1, lon1, lat2, lon2) * 1000;
}

/** Distance approchée (m) d'un point à une polyligne, par projection locale autour du point. */
function distanceToLineMeters(lat: number, lon: number, coords: [number, number][]): number {
    if (coords.length === 0) return Infinity;
    if (coords.length === 1) return geodesicMeters(lat, lon, coords[0][1], coords[0][0]);
    const kx = Math.cos(lat * RAD);
    const proj = ([x, y]: [number, number]) => [(x - lon) * kx, y - lat];
    let best = Infinity;
    let bestPoint: [number, number] = coords[0];
    for (let i = 0; i < coords.length - 1; i++) {
        const [ax, ay] = proj(coords[i]);
        const [bx, by] = proj(coords[i + 1]);
        const dx = bx - ax, dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const tt = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
        const px = ax + tt * dx, py = ay + tt * dy;
        const d2 = px * px + py * py;
        if (d2 < best) {
            best = d2;
            bestPoint = [px / kx + lon, py + lat];
        }
    }
    return geodesicMeters(lat, lon, bestPoint[1], bestPoint[0]);
}

/** Arrondi d'un numeric PostgreSQL à 2 décimales (demi vers l'extérieur). */
function round2(x: number): number {
    const r = Math.round(Math.abs(x) * 100 + 1e-9) / 100;
    return x < 0 ? -r : r;
}

/** rint() de PostGIS (ST_SnapToGrid) : arrondi au plus proche, égalité vers le pair. */
function rint(x: number): number {
    const f = Math.floor(x);
    const diff = x - f;
    if (diff > 0.5) return f + 1;
    if (diff < 0.5) return f;
    return f % 2 === 0 ? f : f + 1;
}

function validateBounds(minLat: number, maxLat: number, minLon: number, maxLon: number) {
    if (minLat < -90 || maxLat > 90 || minLat >= maxLat) throw badRequest("Invalid latitude");
    if (minLon < -180 || maxLon > 180 || minLon >= maxLon) throw badRequest("Invalid longitude");
}

interface Bounds {
    minLat: number;
    maxLat: number;
    minLon: number;
    maxLon: number;
}

function readBounds(q: URLSearchParams, lonMin = "minLon", lonMax = "maxLon"): Bounds {
    const b = {
        minLat: num(q, "minLat")!,
        maxLat: num(q, "maxLat")!,
        minLon: num(q, lonMin)!,
        maxLon: num(q, lonMax)!,
    };
    validateBounds(b.minLat, b.maxLat, b.minLon, b.maxLon);
    return b;
}

/** ST_Within(point, enveloppe) : strictement à l'intérieur. */
const within = (b: Bounds, lon: number, lat: number) =>
    lon > b.minLon && lon < b.maxLon && lat > b.minLat && lat < b.maxLat;

const toXyz = (lon: number, lat: number): [number, number, number] => [
    Math.cos(lat * RAD) * Math.cos(lon * RAD),
    Math.cos(lat * RAD) * Math.sin(lon * RAD),
    Math.sin(lat * RAD),
];

/**
 * `geom && enveloppe` sur le type geography : PostGIS compare des boîtes 3D géocentriques, et les bords de
 * l'enveloppe y sont des arcs de grand cercle. Des points juste à l'intérieur du rectangle planaire sont donc
 * exclus. Reproduit pour les fenêtres de moins de 180° de longitude ; au-delà, la boîte de PostGIS ne
 * correspond plus à la fenêtre (la carte du monde entier revient vide) et la démo s'en tient au rectangle.
 */
function geographyBoxFilter(b: Bounds): (lon: number, lat: number) => boolean {
    if (b.maxLon - b.minLon >= 180) return () => true;
    const ring: [number, number][] = [
        [b.minLon, b.minLat], [b.maxLon, b.minLat], [b.maxLon, b.maxLat], [b.minLon, b.maxLat], [b.minLon, b.minLat],
    ];
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    const steps = 512;
    for (let e = 0; e < 4; e++) {
        const p = toXyz(...ring[e]);
        const q = toXyz(...ring[e + 1]);
        const omega = Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
        for (let k = 0; k <= steps; k++) {
            const s = k / steps;
            const wa = omega === 0 ? 1 - s : Math.sin((1 - s) * omega) / Math.sin(omega);
            const wb = omega === 0 ? s : Math.sin(s * omega) / Math.sin(omega);
            for (let d = 0; d < 3; d++) {
                const v = wa * p[d] + wb * q[d];
                if (v < min[d]) min[d] = v;
                if (v > max[d]) max[d] = v;
            }
        }
    }
    const eps = 1e-9;
    return (lon, lat) => {
        const x = toXyz(lon, lat);
        return x.every((v, d) => v >= min[d] - eps && v <= max[d] + eps);
    };
}

/** Filtre des requêtes de positions : `geom && enveloppe::geography AND ST_Within(geom::geometry, enveloppe)`. */
function geographyWithin(b: Bounds): (lon: number, lat: number) => boolean {
    const box = geographyBoxFilter(b);
    return (lon, lat) => within(b, lon, lat) && box(lon, lat);
}
/** geom && enveloppe : intersection des boîtes, bords compris. */
const intersects = (b: Bounds, lon: number, lat: number) =>
    lon >= b.minLon && lon <= b.maxLon && lat >= b.minLat && lat <= b.maxLat;

// ---------------------------------------------------------------- filtres analytiques

interface AnalyticsFilter {
    startDate: string | null;
    endDate: string | null;
    vesselType: number | null;
    vesselGroup: string | null;
    country: string | null;
    latitude: number | null;
    longitude: number | null;
    radius: number | null;
}

function filterFromBody(body: unknown): AnalyticsFilter {
    const b = (body ?? {}) as Record<string, unknown>;
    const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
    const s = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
    return {
        startDate: s(b.startDate), endDate: s(b.endDate), vesselType: n(b.vesselType),
        vesselGroup: s(b.vesselGroup), country: s(b.country),
        latitude: n(b.latitude), longitude: n(b.longitude), radius: n(b.radius),
    };
}

function filterFromQuery(q: URLSearchParams): AnalyticsFilter {
    const o: Record<string, string | null> = {};
    for (const k of ["startDate", "endDate", "vesselType", "vesselGroup", "country", "latitude", "longitude", "radius"]) {
        o[k] = str(q, k);
    }
    return filterFromBody(o);
}

function validateGeoFilter(f: AnalyticsFilter) {
    const all = f.latitude !== null && f.longitude !== null && f.radius !== null;
    const any = f.latitude !== null || f.longitude !== null || f.radius !== null;
    if (any && !all) throw badRequest("Latitude, longitude and radius must all be provided together");
}

/**
 * Filtres type / groupe / pays communs aux requêtes. `countryJoin` :
 * "inner" pour JOIN mid / country, "left" pour LEFT JOIN (pays absent accepté sans filtre pays).
 */
function vesselMatches(ds: DemoDataset, vesselId: number, f: AnalyticsFilter, countryJoin: "inner" | "left"): boolean {
    const v = ds.vesselById.get(vesselId);
    if (!v || v.vesselType === null) return false;
    const type = ds.typeById.get(v.vesselType);
    if (!type) return false;
    const country = ds.midCountry.get(vesselId) ?? null;
    if (countryJoin === "inner" && country === null) return false;
    if (f.vesselType !== null && type.code !== f.vesselType) return false;
    if (f.vesselGroup !== null && type.vesselGroup !== f.vesselGroup) return false;
    if (f.country !== null && country !== f.country) return false;
    return true;
}

// ---------------------------------------------------------------- positions

function positionFeature(ds: DemoDataset, i: number, extra?: Record<string, unknown>) {
    const p = ds.positions;
    const v = ds.vesselById.get(p.vesselId[i]);
    return {
        type: "Feature",
        id: p.id[i],
        properties: {
            id: p.id[i],
            vesselName: v?.vesselName ?? null,
            vesselId: p.vesselId[i],
            mmsi: v?.mmsi ?? null,
            sog: p.sog[i],
            cog: p.cog[i],
            heading: p.heading[i],
            status: p.status[i],
            baseDateTime: iso(p.t[i]),
            ...extra,
        },
        geometry: { type: "Point", coordinates: [p.lon[i], p.lat[i]] },
    };
}

const collection = (features: unknown[]) => ({ type: "FeatureCollection", features });

function featuresOrNoContent(features: unknown[]): DemoResponse {
    return features.length ? ok(collection(features)) : noContent();
}

/**
 * Dernière position de chaque navire dans [start, end] satisfaisant `keep`
 * (CTE `DISTINCT ON (vessel_id) ... WHERE ... ORDER BY vessel_id, base_date_time DESC`).
 */
function latestInRange(ds: DemoDataset, start: number, end: number, keep: (i: number) => boolean = () => true): number[] {
    const out: number[] = [];
    for (const list of ds.positionsByVessel.values()) {
        for (let k = list.length - 1; k >= 0; k--) {
            const t = ds.positions.t[list[k]];
            if (t >= start && t <= end && keep(list[k])) {
                out.push(list[k]);
                break;
            }
        }
    }
    return out;
}

function latestInBounds(ds: DemoDataset, q: URLSearchParams): DemoResponse {
    const b = readBounds(q);
    const limit = num(q, "limit", false) ?? 200;
    const p = ds.positions;
    const inside = geographyWithin(b);
    const idx = ds.latestIndex.filter((i) => inside(p.lon[i], p.lat[i])).slice(0, limit);
    return featuresOrNoContent(idx.map((i) => positionFeature(ds, i)));
}

function latestByIds(ds: DemoDataset, q: URLSearchParams): DemoResponse {
    const page = num(q, "page", false) ?? 0;
    const size = num(q, "size", false) ?? 50;
    const ids = (q.get("ids") ?? "").split(",").filter(Boolean).map(Number);
    const wanted = ids.length ? new Set(ids) : null;
    const idx = ds.latestIndex.filter((i) => !wanted || wanted.has(ds.positions.vesselId[i]));
    return featuresOrNoContent(idx.slice(page * size, page * size + size).map((i) => positionFeature(ds, i)));
}

function positionsByDate(ds: DemoDataset, q: URLSearchParams): DemoResponse {
    const dateStart = str(q, "dateStart");
    if (!dateStart) throw badRequest("Required parameter 'dateStart' is not present.");
    const b = readBounds(q);
    const [start, end] = dateRange(dateStart, str(q, "dateEnd"));
    const limit = num(q, "limit", false) ?? 200;
    const distinct = (q.get("distinct") ?? "true") !== "false";
    const p = ds.positions;
    const inside = geographyWithin(b);
    const inBox = (i: number) => p.t[i] >= start && p.t[i] <= end && inside(p.lon[i], p.lat[i]);
    let idx: number[];
    if (distinct) {
        idx = [];
        for (const list of ds.positionsByVessel.values()) {
            for (let k = list.length - 1; k >= 0; k--) {
                if (inBox(list[k])) {
                    idx.push(list[k]);
                    break;
                }
            }
        }
    } else {
        idx = [];
        for (let i = 0; i < p.length && idx.length < limit; i++) if (inBox(i)) idx.push(i);
    }
    return featuresOrNoContent(idx.slice(0, limit).map((i) => positionFeature(ds, i)));
}

function positionsOfVessel(ds: DemoDataset, vesselId: number, q: URLSearchParams): DemoResponse {
    const list = ds.positionsByVessel.get(vesselId) ?? [];
    let idx = [...list].reverse();
    const ds_ = str(q, "dateStart");
    const de = str(q, "dateEnd");
    if (ds_ || de) {
        const [start, end] = dateRange(ds_, de);
        idx = idx.filter((i) => ds.positions.t[i] >= start && ds.positions.t[i] <= end);
    }
    return featuresOrNoContent(idx.map((i) => positionFeature(ds, i)));
}

function positionsAround(ds: DemoDataset, q: URLSearchParams, path: string): DemoResponse {
    const vesselId = num(q, "vesselId")!;
    const radiusKm = num(q, "radiusKm", false) ?? 50.0;
    const date = (q.get("date") ?? "").trim();
    const p = ds.positions;

    let target: number | undefined;
    if (radiusKm <= 0 || radiusKm > 500) throw badRequest("Radius must be > 0 and <= 500.0 km");
    const list = ds.positionsByVessel.get(vesselId) ?? [];
    if (!date) {
        target = list[list.length - 1];
        if (target === undefined) return fail(404, "No positions found for target vessel", path);
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        const day = parseDay(date);
        if (day > Date.now() / 1000) throw badRequest("Invalid or future date format");
        target = [...list].reverse().find((i) => p.t[i] >= day && p.t[i] <= day + DAY - 1);
        if (target === undefined) return fail(404, "No position found for the vessel at the given day", path);
    } else {
        const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(date);
        if (!m) throw badRequest("Invalid or future date format");
        const ts = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000;
        if (ts > Date.now() / 1000) throw badRequest("Invalid or future date format");
        target = list.find((i) => p.t[i] === ts);
        if (target === undefined) return fail(404, "No position found for vessel at the given time", path);
    }

    const tLat = p.lat[target], tLon = p.lon[target], tTime = p.t[target];
    const window = 12 * 3600;
    const features = [];
    for (const i of ds.latestIndex) {
        if (p.vesselId[i] === vesselId) continue;
        if (p.t[i] < tTime - window || p.t[i] > tTime + window) continue;
        if (geodesicMeters(tLat, tLon, p.lat[i], p.lon[i]) > radiusKm * 1000) continue;
        features.push(positionFeature(ds, i, { distanceKm: haversineKm(tLat, tLon, p.lat[i], p.lon[i]) }));
    }
    return featuresOrNoContent(features);
}

// ---------------------------------------------------------------- analyses

function trafficDensity(ds: DemoDataset, q: URLSearchParams): DemoResponse {
    const b = readBounds(q);
    const g = num(q, "gridSize", false) ?? 0.1;
    if (g <= 0) throw badRequest("gridSize must be greater than 0");
    const f = filterFromQuery(q);
    const p = ds.positions;
    const keep = (i: number) => intersects(b, p.lon[i], p.lat[i]) && vesselMatches(ds, p.vesselId[i], f, "inner");
    // Sans date : vue latest_positions puis filtres. Avec dates : filtres dans la CTE, avant DISTINCT ON.
    const source = f.startDate === null && f.endDate === null
        ? ds.latestIndex.filter(keep)
        : latestInRange(ds, ...dateRange(f.startDate, f.endDate), keep);
    const cells = new Map<string, { x: number; y: number; n: number }>();
    for (const i of source) {
        const x = rint(p.lon[i] / g) * g;
        const y = rint(p.lat[i] / g) * g;
        const key = `${x}|${y}`;
        const c = cells.get(key);
        if (c) c.n++;
        else cells.set(key, { x, y, n: 1 });
    }
    const rows = [...cells.values()]
        .map((c) => ({ lat: c.y + g / 2, lon: c.x + g / 2 / Math.cos(c.y * RAD), density: c.n }))
        .sort((a, b2) => b2.density - a.density);
    if (!rows.length) return noContent();
    return ok(collection(rows.map((r) => ({
        type: "Feature",
        id: `${r.lat}-${r.lon}`,
        properties: r,
        geometry: { type: "Point", coordinates: [r.lon, r.lat] },
    }))));
}

function countryPresence(ds: DemoDataset, q: URLSearchParams, body: unknown): DemoResponse {
    const topN = num(q, "topN", false) ?? 10;
    const f = filterFromBody(body);
    const p = ds.positions;
    const hasDate = f.startDate !== null || f.endDate !== null;
    const hasGeo = f.latitude !== null && f.longitude !== null && f.radius !== null;
    const source = hasDate ? latestInRange(ds, ...dateRange(f.startDate, f.endDate)) : ds.latestIndex;
    const counts = new Map<string, number>();
    for (const i of source) {
        const vid = p.vesselId[i];
        if (!vesselMatches(ds, vid, f, "inner")) continue;
        if (hasGeo && geodesicMeters(f.latitude!, f.longitude!, p.lat[i], p.lon[i]) > f.radius!) continue;
        const c = ds.midCountry.get(vid)!;
        counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    const rows = [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, topN)
        .map(([countryName, vesselCount]) => ({
            countryName, alpha2: ds.alpha2ByName.get(countryName) ?? null, vesselCount,
        }));
    return ok(rows);
}

function filteredTrajectories(ds: DemoDataset, f: AnalyticsFilter, timeFilter: (t: RawTrajectory) => boolean): RawTrajectory[] {
    const hasGeo = f.latitude !== null && f.longitude !== null && f.radius !== null;
    return ds.trajectories.filter((t) =>
        vesselMatches(ds, t.vesselId, f, "left") &&
        timeFilter(t) &&
        (!hasGeo || distanceToLineMeters(f.latitude!, f.longitude!, t.coords) <= f.radius!));
}

function vesselTypeStatistics(ds: DemoDataset, q: URLSearchParams, body: unknown): DemoResponse {
    const topN = num(q, "topN", false) ?? 10;
    const f = filterFromBody(body);
    validateGeoFilter(f);
    let timeFilter = (_t: RawTrajectory) => true;
    if (f.startDate !== null || f.endDate !== null) {
        const [start, end] = dateRange(f.startDate, f.endDate);
        timeFilter = (t) => t.start >= start && t.end <= end;
    }
    const groups = new Map<number, RawTrajectory[]>();
    for (const t of filteredTrajectories(ds, f, timeFilter)) {
        const type = ds.vesselById.get(t.vesselId)!.vesselType!;
        const list = groups.get(type) ?? [];
        list.push(t);
        groups.set(type, list);
    }
    const sum = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);
    const avg = (xs: (number | null)[]) => {
        const v = xs.filter((x): x is number => x !== null);
        return v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0;
    };
    const rows = [...groups.entries()].map(([code, list]) => {
        const type = ds.typeById.get(code)!;
        const dist = list.map((t) => t.distanceNm);
        const dur = list.map((t) => t.durationMinutes);
        const totalHours = sum(dur) / 60;
        return {
            vesselTypeId: code,
            vesselTypeDescription: type.description,
            vesselGroup: type.vesselGroup,
            trajectoryCount: list.length,
            totalDistanceKm: round2(sum(dist) * 1.852),
            avgSpeedKmh: round2(avg(list.map((t) => t.avgSpeed)) * 1.852),
            avgDistanceKm: round2(avg(dist) * 1.852),
            totalDurationHours: round2(totalHours),
            avgDurationHours: round2(avg(dur) / 60),
            efficiencyKmh: round2(totalHours ? (sum(dist) * 1.852) / totalHours : 0),
        };
    });
    rows.sort((a, b) => b.totalDistanceKm - a.totalDistanceKm || a.vesselTypeId - b.vesselTypeId);
    return ok(rows.slice(0, topN));
}

function seasonality(ds: DemoDataset, q: URLSearchParams, body: unknown): DemoResponse {
    const f = filterFromBody(body);
    validateGeoFilter(f);
    const granularity = (q.get("granularity") ?? "AUTO").toUpperCase();
    const yearParam = num(q, "year", false);
    const year = (t: number) => new Date(t * 1000).getUTCFullYear();
    const month = (t: number) => new Date(t * 1000).getUTCMonth() + 1;

    type Row = { value: number | null; year: number; date: string | null; endDate: string | null; trajectoryCount: number };
    let rows: Row[];
    let resolved: string;

    if (f.startDate === null && f.endDate === null) {
        const y = yearParam ?? Math.max(...ds.trajectories.map((t) => year(t.start)));
        resolved = "MONTH";
        const list = filteredTrajectories(ds, f, (t) => year(t.start) === y);
        rows = Array.from({ length: 12 }, (_, k) => ({
            value: k + 1, year: y, date: null, endDate: null,
            trajectoryCount: list.filter((t) => month(t.start) === k + 1).length,
        }));
    } else {
        const startDay = f.startDate ? parseDay(f.startDate) : todayStart();
        const endDay = f.endDate ? parseDay(f.endDate) : startDay;
        if (endDay < startDay) throw badRequest("End date must be after or equal to start date");
        const days = Math.round((endDay - startDay) / DAY);
        const start = startDay, end = endDay + DAY - 1;
        resolved = granularity === "AUTO"
            ? days === 0 ? "HOUR" : days <= 31 ? "DAY" : days <= 90 ? "WEEK" : "MONTH"
            : granularity;
        if (resolved === "HOUR" && days > 0) throw badRequest("HOUR granularity is only allowed for a single day range");
        if (resolved === "DAY" && days > 90) throw badRequest("DAY granularity is not allowed for ranges over 90 days");

        if (resolved === "HOUR") {
            const list = filteredTrajectories(ds, f, (t) => t.start >= startDay && t.start < startDay + DAY);
            rows = Array.from({ length: 24 }, (_, h) => ({
                value: h, year: year(startDay), date: dayString(startDay), endDate: null,
                trajectoryCount: list.filter((t) => Math.floor((t.start - startDay) / 3600) === h).length,
            }));
        } else {
            const list = filteredTrajectories(ds, f, (t) => t.start >= start && t.start <= end);
            const buckets: { from: number; to: number; row: Omit<Row, "trajectoryCount"> }[] = [];
            if (resolved === "DAY") {
                for (let d = startDay; d <= end; d += DAY) {
                    buckets.push({ from: d, to: d + DAY, row: { value: null, year: year(d), date: dayString(d), endDate: null } });
                }
            } else if (resolved === "WEEK") {
                const dow = (new Date(startDay * 1000).getUTCDay() + 6) % 7;
                for (let w = startDay - dow * DAY; w <= endDay; w += 7 * DAY) {
                    buckets.push({
                        from: w, to: w + 7 * DAY,
                        row: {
                            value: null, year: year(w), date: dayString(Math.max(w, startDay)),
                            endDate: dayString(Math.min(w + 6 * DAY, endDay)),
                        },
                    });
                }
            } else if (resolved === "MONTH") {
                const s = new Date(startDay * 1000);
                let y = s.getUTCFullYear(), m = s.getUTCMonth();
                for (;;) {
                    const from = Date.UTC(y, m, 1) / 1000;
                    if (from > endDay) break;
                    const to = Date.UTC(y, m + 1, 1) / 1000;
                    buckets.push({
                        from, to,
                        row: {
                            value: m + 1, year: y, date: dayString(Math.max(from, startDay)),
                            endDate: dayString(Math.min(to - DAY, endDay)),
                        },
                    });
                    if (++m === 12) { m = 0; y++; }
                }
            } else {
                throw badRequest("Unexpected granularity");
            }
            rows = buckets.map((bk) => ({
                ...bk.row,
                trajectoryCount: list.filter((t) => t.start >= bk.from && t.start < bk.to).length,
            }));
        }
    }
    if (rows.every((r) => r.trajectoryCount === 0)) return ok([]);
    return ok(rows.map((r) => ({ ...r, granularity: resolved })));
}

// ---------------------------------------------------------------- navires

const VESSEL_FIELDS: (keyof VesselDto)[] = [
    "id", "mmsi", "imo", "vesselName", "callSign", "vesselType", "vesselTypeName", "cargoType", "cargoTypeName",
    "length", "width", "draft", "transceiverClass", "baseDateTime", "locked", "country",
];

function vesselList(ds: DemoDataset, q: URLSearchParams): DemoResponse {
    const page = num(q, "page", false) ?? 0;
    const size = num(q, "size", false) ?? 100;
    const [sortField, sortDir = "asc"] = (q.get("sort") ?? "id,asc").split(",");
    if (!VESSEL_FIELDS.includes(sortField as keyof VesselDto)) throw badRequest(`No property '${sortField}' found`);
    const key = sortField as keyof VesselDto;
    const desc = sortDir.toLowerCase() === "desc";

    const lower = (s: string | null) => (s ?? "").toLowerCase();
    const country = str(q, "country");
    const vesselType = num(q, "vesselType", false);
    const vesselGroup = str(q, "vesselGroup");
    const mid = num(q, "mid", false);
    const mmsi = str(q, "mmsi");
    const name = str(q, "name");
    const search = str(q, "search");
    const range = (k: "length" | "width" | "draft") => [num(q, `min${k[0].toUpperCase()}${k.slice(1)}`, false), num(q, `max${k[0].toUpperCase()}${k.slice(1)}`, false)];
    const ranges = (["length", "width", "draft"] as const).map((k) => [k, ...range(k)] as const);

    const rows = ds.vessels.filter((v) => {
        if (country && lower(v.country) !== country.toLowerCase()) return false;
        if (vesselType !== undefined && v.vesselType !== vesselType) return false;
        if (vesselGroup && (v.vesselType === null || ds.typeById.get(v.vesselType)?.vesselGroup !== vesselGroup)) return false;
        if (mid !== undefined && Number(v.mmsi.slice(0, 3)) !== mid) return false;
        if (mmsi && v.mmsi !== mmsi) return false;
        if (name && !lower(v.vesselName).includes(name.toLowerCase())) return false;
        if (search) {
            if (/^\d+$/.test(search)) {
                if (v.mmsi !== search) return false;
            } else if (!lower(v.vesselName).includes(search.toLowerCase())) return false;
        }
        for (const [k, min, max] of ranges) {
            const x = v[k];
            if (min !== undefined && (x === null || x < min)) return false;
            if (max !== undefined && (x === null || x > max)) return false;
        }
        return true;
    });

    // ORDER BY PostgreSQL : NULLS LAST en ordre croissant, NULLS FIRST en décroissant.
    rows.sort((a, b) => {
        const x = a[key], y = b[key];
        if (x === y) return a.id - b.id;
        if (x === null || x === undefined) return desc ? -1 : 1;
        if (y === null || y === undefined) return desc ? 1 : -1;
        const c = typeof x === "number" && typeof y === "number"
            ? x - y
            : String(x).localeCompare(String(y), "en");
        return (desc ? -c : c) || a.id - b.id;
    });

    return ok({
        content: rows.slice(page * size, page * size + size),
        page: { size, number: page, totalElements: rows.length, totalPages: Math.ceil(rows.length / size) },
    });
}

// ---------------------------------------------------------------- routeur

const emptyCollection = () => ok(collection([]));

export function handleDemoRequest(
    ds: DemoDataset,
    method: string,
    endpoint: string,
    body?: unknown,
): DemoResponse {
    const url = new URL(endpoint, "http://demo.local");
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const q = url.searchParams;
    const m = method.toUpperCase();
    let match: RegExpExecArray | null;

    try {
        if (m === "POST") {
            if (path === "/api/v1/auth/login") return ok({ token: "demo" });
            if (path === "/api/v1/analytics/country-presence") return countryPresence(ds, q, body);
            if (path === "/api/v1/statistics/vessel-type-statistics") return vesselTypeStatistics(ds, q, body);
            if (path === "/api/v1/statistics/seasonality") return seasonality(ds, q, body);
            return fail(403, READ_ONLY_MESSAGE, path);
        }
        if (m !== "GET") return fail(403, READ_ONLY_MESSAGE, path);

        if ((match = /^\/api\/v1\/users\/(\d+)$/.exec(path))) {
            return Number(match[1]) === ds.user.id
                ? ok(ds.user)
                : fail(401, "You are not allowed to see this account", path);
        }
        if (path === "/api/v1/users/role") return ok([]);
        if (path === "/api/v1/positions/latest/in-bounds") return latestInBounds(ds, q);
        if (path === "/api/v1/positions/latest") return latestByIds(ds, q);
        if (path === "/api/v1/positions/radius") return positionsAround(ds, q, path);
        if (path === "/api/v1/positions") return positionsByDate(ds, q);
        if ((match = /^\/api\/v1\/positions\/(\d+)$/.exec(path))) return positionsOfVessel(ds, Number(match[1]), q);
        if (path === "/api/v1/analytics/traffic-density") return trafficDensity(ds, q);
        if (path === "/api/v1/vessels") return vesselList(ds, q);
        if ((match = /^\/api\/v1\/vessels\/userId\/\d+$/.exec(path))) return ok([]);
        if ((match = /^\/api\/v1\/vessels\/(\d+)$/.exec(path))) {
            const v = ds.vesselById.get(Number(match[1]));
            return v ? ok(v) : fail(404, "Vessel not found", path);
        }
        if (path === "/api/v1/country") return ok(ds.countries);
        if (path === "/api/v1/vessel-type") return ok(ds.vesselTypes);
        // Couches dont les données (ports, aires protégées WDPA) ne sont pas incluses dans la démo.
        if (path === "/api/v1/ports") return noContent();
        if (path === "/api/v1/ports/nearest" || path === "/api/v1/ports/bounds") return emptyCollection();
        if (path === "/api/v1/trajectories/port-routes") return emptyCollection();
        if (path === "/api/v1/protected-area") return emptyCollection();
        if (path.startsWith("/api/v1/request-property") || path === "/api/v1/users" || path.startsWith("/api/v1/uploads")) {
            return fail(403, READ_ONLY_MESSAGE, path);
        }
        return fail(404, "Not found in the offline demo", path);
    } catch (e) {
        if (e instanceof HttpError) return fail(e.status, e.message, path);
        throw e;
    }
}
