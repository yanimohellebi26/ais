/**
 * Prédictions du modèle entraîné (notebooks/train_eco_v2.py), calculées d'avance pour 50 navires qu'il n'a
 * jamais vus, une fenêtre chacun, tirée au hasard. Rien n'est calculé ici sauf les erreurs, refaites à
 * partir des positions du fichier.
 */
import { useEffect, useState } from "react";
import { distanceMeters, type HorizonResult, type LonLat } from "./estimate.ts";

export interface ModelWindow {
    vesselId: number;
    /** heure de départ de la prédiction, en secondes depuis le début de la journée */
    t0: number;
    /** une position par minute ; les vingt premières minutes sont l'entrée du modèle */
    observed: LonLat[];
    /** null quand le navire n'a pas émis à cette minute */
    actual: (LonLat | null)[];
    model: LonLat[];
    constant: LonLat[];
}

export interface ModelBundle {
    /** erreurs moyennes en mètres ; last : dernière vitesse et dernier cap reçus, la référence naïve la plus forte */
    test: { day: string; vessels: number; windows: number; horizons: number[]; model: number[]; constant: number[]; last: number[] };
    windows: ModelWindow[];
}

export type Method = "model" | "constant";

/** La prédiction s'affiche quand la relecture est à moins de 90 secondes de son départ. */
const NEAR = 90;

export function windowAt(bundle: ModelBundle | null, vesselId: number | null, t: number): ModelWindow | null {
    return bundle?.windows.find((w) => w.vesselId === vesselId && Math.abs(w.t0 - t) <= NEAR) ?? null;
}

/** Fenêtre du navire suivant dans la liste, en boucle. */
export function nextWindow(bundle: ModelBundle, vesselId: number): ModelWindow {
    return bundle.windows.find((w) => w.vesselId > vesselId) ?? bundle.windows[0];
}

export function windowErrors(w: ModelWindow, method: Method, horizons: number[]): HorizonResult[] {
    return horizons.map((minutes) => {
        const predicted = w[method][minutes - 1], actual = w.actual[minutes - 1];
        return {
            minutes, predicted,
            actual: actual && { t: w.t0 + minutes * 60, position: actual },
            errorM: actual && distanceMeters(predicted, actual),
        };
    });
}

let bundlePromise: Promise<ModelBundle> | null = null;
export function loadModel(): Promise<ModelBundle> {
    bundlePromise ??= fetch(`${import.meta.env.BASE_URL}demo/model.json`)
        .then((r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return r.json() as Promise<ModelBundle>;
        })
        .catch((e) => {
            bundlePromise = null;
            throw e;
        });
    return bundlePromise;
}

/** null tant que le fichier n'est pas là ; sans lui, la démo garde l'estimation à vitesse constante. */
export function useModel(): ModelBundle | null {
    const [bundle, setBundle] = useState<ModelBundle | null>(null);
    useEffect(() => {
        let alive = true;
        loadModel().then((b) => alive && setBundle(b)).catch(() => undefined);
        return () => {
            alive = false;
        };
    }, []);
    return bundle;
}
