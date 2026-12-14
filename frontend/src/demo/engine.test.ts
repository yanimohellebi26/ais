/**
 * Compare le moteur de la démo aux réponses de la vraie API (backend Spring Boot + PostgreSQL/PostGIS),
 * enregistrées sur le même jeu de données par docs/demo/record_api.py.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDataset, type DemoBundle } from "./dataset";
import { geodesicMeters, handleDemoRequest, READ_ONLY_MESSAGE } from "./engine";

const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8"));
const bundle = read("../../public/demo/ais-demo.json") as DemoBundle;
const fixtures = read("./__fixtures__/api_responses.json") as {
    cases: { method: string; path: string; body: unknown; status: number; response: any }[];
};
const ds = buildDataset(bundle);

const run = (c: { method: string; path: string; body: unknown }) => handleDemoRequest(ds, c.method, c.path, c.body);
const featureIds = (fc: any) => new Set<number>((fc?.features ?? []).map((f: any) => f.properties.vesselId));

describe("jeu de données", () => {
    it("décode toutes les positions et une dernière position par navire", () => {
        expect(ds.positions.length).toBe(bundle.meta.positions);
        expect(ds.latestIndex.length).toBe(ds.positionsByVessel.size);
        expect(ds.vessels.length).toBe(bundle.meta.vessels);
    });
});

describe("réponses identiques à l'API réelle", () => {
    for (const c of fixtures.cases) {
        const label = `${c.method} ${decodeURIComponent(c.path)}${c.body ? " " + JSON.stringify(c.body).replace(/"\w+":null,?/g, "") : ""}`;
        it(label, () => {
            const res = run(c);
            const expected = c.response;
            const actual = res.data as any;
            expect(res.status).toBe(c.status);
            if (c.status === 204) expect(actual).toBe("");
            if (c.status !== 200) return;
            const path = c.path.split("?")[0];

            if (path === "/api/v1/positions/latest/in-bounds" || path === "/api/v1/positions") {
                // pas d'ORDER BY côté SQL : on compare les navires retenus
                expect(featureIds(actual)).toEqual(featureIds(expected));
            } else if (path === "/api/v1/positions/latest") {
                const byId = (fc: any) => [...fc.features].sort((a: any, b: any) => a.id - b.id);
                expect(byId(actual)).toEqual(byId(expected));
            } else if (path === "/api/v1/positions/radius") {
                const target = expected.features[0]?.properties;
                const fixtureIds = featureIds(expected);
                const engineIds = featureIds(actual);
                expect(engineIds).toEqual(fixtureIds);
                const dist = new Map(expected.features.map((f: any) => [f.properties.vesselId, f.properties.distanceKm]));
                for (const f of actual.features) expect(f.properties.distanceKm).toBeCloseTo(dist.get(f.properties.vesselId) as number, 6);
                expect(target).toBeDefined();
            } else if (/^\/api\/v1\/positions\/\d+$/.test(path)) {
                expect(actual).toEqual(expected);
            } else if (path === "/api/v1/analytics/traffic-density") {
                const cells = (fc: any) => new Map(fc.features.map((f: any) => [
                    `${f.properties.lat.toFixed(9)}|${f.properties.lon.toFixed(9)}`, f.properties.density,
                ]));
                expect(cells(actual)).toEqual(cells(expected));
            } else if (path === "/api/v1/analytics/country-presence") {
                expect(actual.map((r: any) => r.vesselCount)).toEqual(expected.map((r: any) => r.vesselCount));
                const exp = new Map(expected.map((r: any) => [r.countryName, r]));
                for (const r of actual) if (exp.has(r.countryName)) expect(r).toEqual(exp.get(r.countryName));
            } else if (path === "/api/v1/statistics/vessel-type-statistics") {
                expect(actual.map((r: any) => r.vesselTypeId)).toEqual(expected.map((r: any) => r.vesselTypeId));
                actual.forEach((r: any, i: number) => {
                    for (const [k, v] of Object.entries(expected[i])) {
                        if (typeof v === "number") expect(Math.abs(r[k] - v)).toBeLessThanOrEqual(0.011);
                        else expect(r[k]).toEqual(v);
                    }
                });
            } else if (path === "/api/v1/statistics/seasonality") {
                expect(actual).toEqual(expected);
            } else if (path === "/api/v1/vessels") {
                expect(actual.page).toEqual(expected.page);
                const field = new URLSearchParams(c.path.split("?")[1]).get("sort")!.split(",")[0];
                expect(actual.content.map((v: any) => v[field])).toEqual(expected.content.map((v: any) => v[field]));
                if (field === "id") expect(actual.content).toEqual(expected.content);
            } else {
                expect(actual).toEqual(expected);
            }
        });
    }
});

describe("comportements propres à la démo", () => {
    it("refuse les écritures", () => {
        const res = handleDemoRequest(ds, "POST", "/api/v1/request-property", {});
        expect(res.status).toBe(403);
        expect((res.data as any).message).toBe(READ_ONLY_MESSAGE);
        expect(handleDemoRequest(ds, "DELETE", "/api/v1/users/1").status).toBe(403);
    });

    it("affiche tous les navires quand la carte couvre le globe (requête que PostGIS laisse vide)", () => {
        const res = handleDemoRequest(ds, "GET",
            "/api/v1/positions/latest/in-bounds?minLat=-85&maxLat=85&minLon=-179.9999&maxLon=179.9999&limit=10000");
        expect((res.data as any).features.length).toBe(ds.latestIndex.length);
    });

    it("rend l'utilisateur de démonstration", () => {
        expect(handleDemoRequest(ds, "GET", `/api/v1/users/${ds.user.id}`).data).toEqual(ds.user);
    });

    it("calcule la distance géodésique de l'exemple de Vincenty (Flinders Peak - Buninyong)", () => {
        const dms = (d: number, m: number, s: number) => Math.sign(d) * (Math.abs(d) + m / 60 + s / 3600);
        const meters = geodesicMeters(dms(-37, 57, 3.7203), dms(144, 25, 29.5244), dms(-37, 39, 10.1561), dms(143, 55, 35.3839));
        expect(meters).toBeCloseTo(54972.271, 2);
    });
});
