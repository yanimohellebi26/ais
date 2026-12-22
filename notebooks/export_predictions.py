#!/usr/bin/env python3
"""Précalcule des prédictions du modèle v2 pour la démo (JSON statique).

Tire au hasard une fenêtre pour N navires absents de l'entraînement et de la validation
(excluded_mmsi.json, écrit par train_eco_v2.py) : aucun choix selon la qualité du résultat.
Les données viennent du CSV NOAA à la minute de l'échantillon de la démo
(docs/demo/subsample.py avec un pas d'une minute), pas des tracés simplifiés d'ais-demo.json.

    python -u export_predictions.py --data AIS_DEMO.csv --model-dir eco_output_v2 \
        --output demo-predictions.json

Les erreurs sont calculées sur les coordonnées arrondies du fichier : on peut les
retrouver à partir du JSON seul.
"""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from ais_tracks import (VESSEL_GROUPS, build_windows, clean_positions, from_local, haversine,
                        load_positions, predict_constant_velocity)
from train_eco_v2 import HORIZONS, N_IN, N_OUT, load_checkpoint, predict


def pick_windows(windows, n, seed):
    """Une fenêtre au hasard pour chacun de n navires tirés au hasard."""
    rng = np.random.default_rng(seed)
    ids = np.unique(windows["mmsi"])
    ids = rng.choice(ids, size=min(n, len(ids)), replace=False)
    rows = [int(rng.choice(np.flatnonzero(windows["mmsi"] == m))) for m in ids]
    return {k: v[rows] for k, v in windows.items()}


def coordinates(xy, lat0, lon0):
    """[lon, lat] arrondis à 1e-5 degré (environ 1 m)."""
    lat, lon = from_local(xy[..., 0].astype(float), xy[..., 1].astype(float), lat0, lon0)
    return np.round(np.stack([(lon + 180) % 360 - 180, lat], axis=-1), 5)


def error_table(pred, actual, valid):
    err = haversine(pred[:, 1], pred[:, 0], actual[:, 1], actual[:, 0])
    return {str(h): dict(ADE_m=round(float(err[:h][valid[:h]].mean()), 1),
                         FDE_m=round(float(err[h - 1]), 1)) for h in HORIZONS}


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--data", nargs="+", required=True)
    p.add_argument("--model-dir", default="eco_output_v2")
    p.add_argument("--output", default="demo-predictions.json")
    p.add_argument("--vessels", type=int, default=50)
    p.add_argument("--seed", type=int, default=42)
    args = p.parse_args()

    model_dir = Path(args.model_dir)
    excluded = json.loads((model_dir / "excluded_mmsi.json").read_text(encoding="utf-8"))
    model, stats = load_checkpoint(model_dir / "model_v2.pth")

    df = clean_positions(load_positions(args.data))
    n_vessels = df["MMSI"].nunique()
    df = df[~df["MMSI"].isin(excluded)]
    n_unseen = df["MMSI"].nunique()
    windows = build_windows(df, N_IN, N_OUT, horizons=HORIZONS)
    n_eligible = len(np.unique(windows["mmsi"]))
    windows = pick_windows(windows, args.vessels, args.seed)
    pred_model = predict(model, windows, stats, "cpu")
    pred_constant = predict_constant_velocity(windows["track"], N_OUT)

    items = []
    for i in range(len(windows["t0"])):
        origin = windows["lat0"][i], windows["lon0"][i]
        valid = windows["valid"][i]
        observed, actual, by_model, by_constant = (
            coordinates(xy[i], *origin) for xy in
            (windows["track"], windows["target"], pred_model, pred_constant))
        items.append(dict(
            mmsi=int(windows["mmsi"][i]),
            type=VESSEL_GROUPS[windows["group"][i]],
            t0=datetime.fromtimestamp(windows["t0"][i], timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            observed=observed.tolist(),
            # null : minute sans mesure exploitable, exclue des erreurs.
            actual=[c if ok else None for c, ok in zip(actual.tolist(), valid)],
            model=by_model.tolist(),
            constant_velocity=by_constant.tolist(),
            errors=dict(model=error_table(by_model, actual, valid),
                        constant_velocity=error_table(by_constant, actual, valid)),
        ))
    bundle = dict(
        meta=dict(
            generated=datetime.now(timezone.utc).isoformat(timespec="seconds"),
            source=[Path(f).name for f in args.data],
            precomputed=True, seed=args.seed,
            selection="navires tirés au hasard hors entraînement et validation, une fenêtre au hasard "
                      "par navire en route (2 nœuds ou plus en moyenne sur l'entrée)",
            vessels_in_file=n_vessels, vessels_unseen=n_unseen, vessels_eligible=n_eligible,
            input_minutes=N_IN, output_minutes=N_OUT, horizons=list(HORIZONS),
        ),
        windows=items,
    )
    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(bundle, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"{n_vessels} navires, {n_unseen} hors entraînement, {n_eligible} éligibles, {len(items)} exportés")
    for h in map(str, HORIZONS):
        means = [np.mean([w["errors"][k][h]["ADE_m"] for w in items]) for k in ("model", "constant_velocity")]
        print(f"  ADE {h} min : modèle {means[0]:.0f} m, vitesse constante {means[1]:.0f} m")
    print(f"-> {out} ({out.stat().st_size / 1024:.0f} Ko)")


if __name__ == "__main__":
    main()
