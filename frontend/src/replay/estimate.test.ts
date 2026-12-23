/** Estimation à vitesse et cap constants, comparée aux messages réels. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deadReckon, distanceMeters, estimatesAt, nearestFullEstimate, originAt, sampleStats, type LonLat } from "./estimate";
import stats from "./estimate-stats.json";
import { decodeReplay, type Track } from "./tracks";

/** Navire qui suit exactement `course(minute)` à 12 nœuds, un message toutes les 5 minutes. */
function sail(course: (minute: number) => number, minutes = 60): Track {
    const k: Track = { vesselId: 7, t: [], lon: [], lat: [], sog: [], cog: [], heading: [], held: [] };
    let p: LonLat = [-90, 28];
    for (let m = 0; m <= minutes; m++) {
        if (m % 5 === 0) {
            k.t.push(m * 60);
            k.lon.push(p[0]);
            k.lat.push(p[1]);
            k.sog.push(12);
            k.cog.push(course(m));
            k.heading.push(null);
            k.held.push(false);
        }
        p = deadReckon(p, 12, course(m), 60);
    }
    return k;
}

const horizonsAt = (k: Track, t: number) => {
    const o = originAt(k, t);
    if (typeof o === "string") throw new Error(o);
    return estimatesAt(k, o)[0].horizons;
};

it("un mille par minute de latitude à 60 nœuds plein nord", () => {
    const [lon, lat] = deadReckon([-70, 40], 60, 0, 3600);
    expect(lon).toBeCloseTo(-70, 9);
    expect(lat).toBeCloseTo(41, 2);
});

describe("trajectoire droite", () => {
    it("donne une erreur proche de 0 à chaque horizon", () => {
        for (const h of horizonsAt(sail(() => 65), 0)) expect(h.errorM).toBeLessThan(20);
    });
});

describe("virage", () => {
    it("donne une erreur qui grandit, égale à la distance entre estimation et route réelle", () => {
        const k = sail((m) => (m < 10 ? 90 : 180));
        const [h10, h20, h30] = horizonsAt(k, 0);
        expect(h10.errorM).toBeLessThan(20);
        // Après 10 min plein sud au lieu de plein est : deux côtés égaux de 2 milles, à angle droit.
        expect(h20.errorM! / (2 * 1852 * Math.SQRT2)).toBeCloseTo(1, 1);
        expect(h30.errorM!).toBeGreaterThan(h20.errorM!);
        expect(h20.errorM).toBeCloseTo(distanceMeters(h20.predicted, h20.actual!.position), 6);
    });
});

it("ne compare pas sans message à ± 2 min 30 de l'horizon", () => {
    const k = sail(() => 90);
    // Silence entre 15 et 25 min : plus rien autour de 20 min.
    const keep = k.t.map((t) => t <= 15 * 60 || t >= 25 * 60);
    const cut = { ...k } as unknown as Record<string, unknown[]>;
    for (const f of ["t", "lon", "lat", "sog", "cog", "heading", "held"]) cut[f] = cut[f].filter((_, i) => keep[i]);
    const [h10, h20, h30] = horizonsAt(cut as unknown as Track, 0);
    expect(h10.errorM).not.toBeNull();
    expect(h20).toMatchObject({ actual: null, errorM: null });
    expect(h30.errorM).not.toBeNull();
});

it("n'estime rien pour un navire à l'arrêt ou silencieux", () => {
    const k = sail(() => 90);
    expect(originAt({ ...k, sog: k.sog.map(() => 0.2) }, 600)).toBe("stopped");
    expect(originAt(k, 2 * 3600)).toBe("silent");
    expect(nearestFullEstimate(k, 2 * 3600)).toBe(30 * 60);
});

it("les chiffres affichés sont ceux de la journée embarquée", () => {
    const replay = decodeReplay(JSON.parse(readFileSync(join(process.cwd(), "public/demo/replay.json"), "utf8")));
    expect(sampleStats(replay.tracks)).toEqual(stats);
});
