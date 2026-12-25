/** Prédictions précalculées du modèle : les erreurs se retrouvent à partir du seul fichier embarqué. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nextWindow, windowAt, windowErrors, type ModelBundle } from "./model";
import { decodeReplay } from "./tracks";

const read = (p: string) => JSON.parse(readFileSync(join(__dirname, p), "utf8"));
const bundle: ModelBundle = read("../../public/demo/model.json");
const source = read("../../../notebooks/results/demo-predictions.json");
const report = read("../../../notebooks/results/v2_report.json");
const replay = decodeReplay(read("../../public/demo/replay.json"));

it("garde les 50 fenêtres tirées au hasard, sur des navires de la démo", () => {
    expect(bundle.windows).toHaveLength(source.windows.length);
    for (const w of bundle.windows) expect(replay.byVessel.has(w.vesselId)).toBe(true);
});

it("retrouve les erreurs calculées à l'entraînement", () => {
    const mean = (method: "model" | "constant") => {
        const e = bundle.windows.map((w) => windowErrors(w, method, [10])[0].errorM).filter((m) => m !== null);
        return e.reduce((a, b) => a + b, 0) / e.length;
    };
    const expected = (method: string) => {
        const e = source.windows.map((w: { errors: Record<string, Record<string, { FDE_m: number | null }>> }) => w.errors[method]["10"].FDE_m)
            .filter((m: number | null) => m !== null);
        return e.reduce((a: number, b: number) => a + b, 0) / e.length;
    };
    expect(mean("model") / expected("model")).toBeCloseTo(1, 2);
    expect(mean("constant") / expected("constant_velocity")).toBeCloseTo(1, 2);
});

it("affiche les erreurs du rapport d'entraînement", () => {
    expect(bundle.test.model).toEqual([10, 30, 60].map((h) => report.test.model_v2.all[h].FDE_m));
    expect(bundle.test.constant).toEqual([10, 30, 60].map((h) => report.test.constant_velocity.all[h].FDE_m));
    expect(bundle.test.last).toEqual([10, 30, 60].map((h) => report.test.last_sog_cog.all[h].FDE_m));
});

describe("choix de la fenêtre", () => {
    const [first, second] = bundle.windows;
    it("s'affiche seulement autour de son heure", () => {
        expect(windowAt(bundle, first.vesselId, first.t0 + 30)).toBe(first);
        expect(windowAt(bundle, first.vesselId, first.t0 + 300)).toBeNull();
        expect(windowAt(null, first.vesselId, first.t0)).toBeNull();
    });
    it("passe au navire suivant, en boucle", () => {
        expect(nextWindow(bundle, first.vesselId)).toBe(second);
        expect(nextWindow(bundle, bundle.windows[bundle.windows.length - 1].vesselId)).toBe(first);
    });
    it("ne compare pas à une minute sans message", () => {
        const w = { ...first, actual: first.actual.map(() => null) };
        expect(windowErrors(w, "model", [10])[0].errorM).toBeNull();
    });
});
