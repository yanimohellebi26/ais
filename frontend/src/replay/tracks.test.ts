/** Relecture de la journée : interpolation, trous de réception, comptage des navires émetteurs. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
    MAX_GAP, decodeReplay, formatClock, linked, pathBetween, shipAt, shipsAt, type ReplayBundle, type Track,
} from "./tracks";

const track = (t: number[], lon: number[], held: boolean[] = []): Track => ({
    vesselId: 1, t, lon, lat: t.map(() => 40), sog: t.map(() => 10), cog: t.map(() => 90),
    heading: t.map(() => null), held: t.map((_, i) => held[i] ?? false),
});

describe("position d'un navire à une heure donnée", () => {
    it("est interpolée entre deux messages proches", () => {
        const k = track([0, 300], [-70, -69]);
        expect(shipAt(k, 150)).toMatchObject({ lon: -69.5, lat: 40, bearing: 90, underWay: true });
        expect(shipAt(k, 0)?.lon).toBe(-70);
        expect(shipAt(k, 300)?.lon).toBe(-69);
    });

    it("disparaît pendant un trou de réception, et revient au message suivant", () => {
        const k = track([0, 300, 300 + MAX_GAP + 1, 1400], [-70, -69, -60, -59]);
        expect(shipAt(k, 299)).not.toBeNull();
        expect(shipAt(k, 301)).toBeNull();
        expect(shipAt(k, 300 + MAX_GAP)).toBeNull();
        expect(shipAt(k, 300 + MAX_GAP + 1)?.lon).toBe(-60);
    });

    it("n'existe pas avant le premier message ni après le dernier", () => {
        const k = track([600, 900], [-70, -69]);
        expect(shipAt(k, 599)).toBeNull();
        expect(shipAt(k, 901)).toBeNull();
    });

    it("reste affichée, à l'arrêt, quand le navire a émis sans bouger", () => {
        const k = track([0, 20000], [-70, -70], [true]);
        expect(shipAt(k, 10000)).toMatchObject({ lon: -70, underWay: false });
    });
});

it("coupe le sillage à chaque trou de réception", () => {
    const k = track([0, 300, 5000, 5300], [-70, -69, -60, -59]);
    expect(pathBetween(k, 0, 5300).map((l) => l.map((c) => c[0]))).toEqual([[-70, -69], [-60, -59, -59]]);
});

it("écrit l'heure sur 24 heures", () => {
    expect(formatClock(14 * 3600 + 5 * 60 + 59)).toBe("14:05");
});

describe("journée du 4 janvier 2023", () => {
    const bundle: ReplayBundle = JSON.parse(readFileSync(join(process.cwd(), "public/demo/replay.json"), "utf8"));
    const replay = decodeReplay(bundle);

    it("contient les 1 998 navires de la démo, avec le même seuil que le navigateur", () => {
        expect(replay.tracks).toHaveLength(1998);
        expect(replay.meta.maxGap).toBe(MAX_GAP);
        for (const k of replay.tracks) for (let i = 1; i < k.t.length; i++) expect(k.t[i] > k.t[i - 1]).toBe(true);
    });

    it("compte les navires dont les messages encadrent l'heure", () => {
        const t = 14 * 3600;
        let expected = 0;
        for (const k of replay.tracks) {
            const before = k.t.filter((x) => x <= t).length - 1;
            if (before >= 0 && (k.t[before] === t || linked(k, before))) expected++;
        }
        const ships = shipsAt(replay, t);
        expect(ships).toHaveLength(expected);
        expect(ships.length).toBeGreaterThan(500);
        expect(ships.length).toBeLessThan(1998);
    });
});
