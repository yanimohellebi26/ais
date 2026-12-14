/**
 * Jeu de données de la démo hors ligne : échantillon réel NOAA chargé par les pipelines ETL,
 * exporté de PostgreSQL et de l'API (voir docs/demo/README.md).
 */

export interface VesselDto {
    id: number;
    mmsi: string;
    imo: string | null;
    vesselName: string | null;
    callSign: string | null;
    vesselType: number | null;
    vesselTypeName: string | null;
    cargoType: number | null;
    cargoTypeName: string | null;
    length: number | null;
    width: number | null;
    draft: number | null;
    transceiverClass: string | null;
    baseDateTime: string | null;
    locked: boolean;
    country: string | null;
}

export interface RawTrajectory {
    vesselId: number;
    start: number;
    end: number;
    durationMinutes: number | null;
    distanceNm: number | null;
    avgSpeed: number | null;
    pointCount: number;
    coords: [number, number][];
}

export interface DemoBundle {
    meta: Record<string, unknown>;
    user: Record<string, unknown> & { id: number };
    vessels: Record<keyof VesselDto, unknown[]>;
    vesselTypes: [number, string, string][];
    countries: [string, string, string, number][];
    midCountry: Record<string, string>;
    positions: {
        id: number[];
        vesselId: number[];
        t0: number;
        t: number[];
        lon: number[];
        lat: number[];
        sog: (number | null)[];
        cog: (number | null)[];
        heading: (number | null)[];
        statusDict: string[];
        status: number[];
    };
    trajectories: RawTrajectory[];
}

export interface Positions {
    length: number;
    id: number[];
    vesselId: number[];
    /** secondes depuis l'époque Unix (UTC) */
    t: number[];
    lon: number[];
    lat: number[];
    sog: (number | null)[];
    cog: (number | null)[];
    heading: (number | null)[];
    status: (string | null)[];
}

export interface VesselTypeInfo {
    code: number;
    description: string;
    vesselGroup: string;
}

export interface CountryInfo {
    name: string;
    alpha2: string;
    alpha3: string;
    mid: number;
}

export interface DemoDataset {
    user: Record<string, unknown> & { id: number };
    vessels: VesselDto[];
    vesselById: Map<number, VesselDto>;
    vesselTypes: VesselTypeInfo[];
    typeById: Map<number, VesselTypeInfo>;
    countries: CountryInfo[];
    alpha2ByName: Map<string, string>;
    /** pays par jointure interne vessel → mid → country (navires sans MID connu absents) */
    midCountry: Map<number, string>;
    positions: Positions;
    /** indices des positions de chaque navire, triées par date croissante */
    positionsByVessel: Map<number, number[]>;
    /** index de la dernière position de chaque navire (vue latest_positions) */
    latestIndex: number[];
    trajectories: RawTrajectory[];
}

function undelta(xs: number[]): number[] {
    const out = new Array<number>(xs.length);
    let acc = 0;
    for (let i = 0; i < xs.length; i++) {
        acc += xs[i];
        out[i] = acc;
    }
    return out;
}

export function buildDataset(bundle: DemoBundle): DemoDataset {
    const cols = bundle.vessels;
    const n = cols.id.length;
    const vessels: VesselDto[] = [];
    for (let i = 0; i < n; i++) {
        const v = {} as Record<string, unknown>;
        for (const key of Object.keys(cols)) v[key] = cols[key as keyof VesselDto][i];
        vessels.push(v as unknown as VesselDto);
    }

    const vesselTypes = bundle.vesselTypes.map(([code, description, vesselGroup]) => ({ code, description, vesselGroup }));
    const countries = bundle.countries.map(([name, alpha2, alpha3, mid]) => ({ name, alpha2, alpha3, mid }));

    const p = bundle.positions;
    const positions: Positions = {
        length: p.id.length,
        id: undelta(p.id),
        vesselId: undelta(p.vesselId),
        t: p.t.map((x) => x + p.t0),
        lon: p.lon,
        lat: p.lat,
        sog: p.sog,
        cog: p.cog,
        heading: p.heading,
        status: p.status.map((s) => (s < 0 ? null : p.statusDict[s])),
    };

    const positionsByVessel = new Map<number, number[]>();
    for (let i = 0; i < positions.length; i++) {
        const vid = positions.vesselId[i];
        let list = positionsByVessel.get(vid);
        if (!list) positionsByVessel.set(vid, (list = []));
        list.push(i);
    }
    const latestIndex: number[] = [];
    for (const list of positionsByVessel.values()) {
        list.sort((a, b) => positions.t[a] - positions.t[b] || positions.id[a] - positions.id[b]);
        latestIndex.push(list[list.length - 1]);
    }
    latestIndex.sort((a, b) => positions.vesselId[a] - positions.vesselId[b]);

    return {
        user: bundle.user,
        vessels,
        vesselById: new Map(vessels.map((v) => [v.id, v])),
        vesselTypes,
        typeById: new Map(vesselTypes.map((t) => [t.code, t])),
        countries,
        alpha2ByName: new Map(countries.map((c) => [c.name, c.alpha2])),
        midCountry: new Map(Object.entries(bundle.midCountry).map(([k, v]) => [Number(k), v])),
        positions,
        positionsByVessel,
        latestIndex,
        trajectories: bundle.trajectories,
    };
}
