#!/usr/bin/env python3
"""Compare le modèle v1 (release model-v1) à deux références, sur les mêmes fenêtres.

Le jeu de test v1 est reconstruit avec le code de train_eco.py lui-même : ses
fonctions sont extraites du fichier (pas recopiées), avec la même graine et les
mêmes filtres. Références : navire immobile et vitesse constante (déplacement
moyen des 5 dernières minutes d'entrée).

Sur eco, avec l'export d'origine :
    python -u evaluate_baselines.py --data ais_data.csv --source v1

À défaut, avec les fichiers NOAA du 1er au 6 janvier 2024 :
    python -u evaluate_baselines.py --data noaa/AIS_2024_01_0[1-6].zip --source noaa
Le découpage n'est alors plus celui du premier entraînement : le test peut
contenir des trajectoires vues par le modèle, ce qui l'avantage.
"""
import argparse
import ast
import gc
import json
import pickle
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from pyproj import Proj
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from torch import nn
from torch.utils.data import Dataset

from ais_tracks import (haversine, load_positions, predict_constant_velocity, predict_still,
                        sample_vessels)

HERE = Path(__file__).resolve().parent
SEED = 42
SEQ_IN, SEQ_OUT = 20, 10
# Valeurs relevées dans eco_output_final/train.log.
V1_LOG = {"ADE_m": 4419.65, "FDE_m": 4773.69, "trajectories": 53_986, "test_windows": 1_523_647}
V1_NAMES = {"extract_trajectories", "correct_speed_vectorized", "correct_position_vectorized",
            "resample_trajectory", "AISTrajDataset", "ImprovedLSTMTransformer"}
V1_CONSTANTS = {"amax_knots", "amax", "proj"}
CAVEATS = {
    "v1": "Positions corrigées et trous interpolés par le prétraitement v1.",
    "noaa": "Test refait depuis les fichiers NOAA : il peut contenir des trajectoires vues à "
            "l'entraînement, ce qui avantage le modèle.",
    "sample": "Essai du script sur un échantillon : ne pas publier ces valeurs.",
}


def load_v1_code(path=HERE / "train_eco.py"):
    """Fonctions et classes de train_eco.py, sans exécuter l'entraînement."""
    tree = ast.parse(Path(path).read_text(encoding="utf-8"))
    kept = [node for node in tree.body
            if (isinstance(node, (ast.FunctionDef, ast.ClassDef)) and node.name in V1_NAMES)
            or (isinstance(node, ast.Assign) and getattr(node.targets[0], "id", None) in V1_CONSTANTS)]
    scope = dict(np=np, pd=pd, torch=torch, nn=nn, Dataset=Dataset, Proj=Proj, sys=sys,
                 StandardScaler=StandardScaler, tqdm=lambda iterable, **_: iterable)
    exec(compile(ast.Module(body=kept, type_ignores=[]), str(path), "exec"), scope)
    missing = (V1_NAMES | V1_CONSTANTS) - scope.keys()
    if missing:
        raise RuntimeError(f"Introuvable dans {path} : {sorted(missing)}")
    return scope


def clean_v1(df):
    """Filtres de la section 2 de train_eco.py."""
    df = df.dropna(subset=["LAT", "LON", "SOG", "COG"])
    df = df.drop_duplicates(subset=["MMSI", "BaseDateTime"])
    df = df[df["LAT"].between(-90, 90) & df["LON"].between(-180, 180)]
    df = df[df["SOG"].between(0.1, 30) & df["COG"].between(0, 360)]
    df = df[df["VesselType"].between(20, 90)]
    df = df.sort_values(["MMSI", "BaseDateTime"])
    dt = df.groupby("MMSI")["BaseDateTime"].diff().dt.total_seconds()
    return df[dt.isna() | dt.between(1, 3600)]


def process_v1(v1, raw_trajs):
    """Corrections et rééchantillonnage v1, plus les minutes sans message (interpolées)."""
    trajs, filled = [], []
    for traj in raw_trajs:
        for _ in range(3):
            traj, _ = v1["correct_speed_vectorized"](traj)
            traj, _ = v1["correct_position_vectorized"](traj)
        res = v1["resample_trajectory"](traj)
        if len(res) < SEQ_IN + SEQ_OUT:
            continue
        seen = traj["BaseDateTime"].dt.floor("min").unique()
        trajs.append(res)
        filled.append(~res["BaseDateTime"].isin(seen).to_numpy())
    return trajs, filled


def predict_model(model, x, scaler, device, batch_size):
    out = []
    with torch.no_grad():
        for i in range(0, len(x), batch_size):
            pred = model(x[i:i + batch_size].to(device))[:, -SEQ_OUT:, :2]
            out.append(pred.float().cpu().numpy())
    return np.concatenate(out) * scaler.scale_ + scaler.mean_


def errors_m(pred, truth, lat0, lon0):
    """Haversine entre positions v1 (nord, est) relatives au départ de la trajectoire."""
    def geo(p):
        return (lat0[:, None] + p[:, :, 0] / 111320,
                lon0[:, None] + p[:, :, 1] / (111320 * np.cos(np.radians(lat0[:, None]))))
    return haversine(*geo(pred), *geo(truth))


def summary(err):
    return dict(ADE_m=round(float(err.mean()), 1), FDE_m=round(float(err[:, -1].mean()), 1),
                ADE_median_m=round(float(np.median(err.mean(axis=1))), 1))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--data", nargs="+", required=True)
    p.add_argument("--source", choices=list(CAVEATS), required=True,
                   help="v1 : export d'origine ; noaa : fichiers bruts ; sample : essai")
    p.add_argument("--model-dir", default=str(HERE / "eco_output_final"))
    p.add_argument("--output", default=str(HERE / "results" / "baselines_v1.json"))
    p.add_argument("--limit-vessels", type=int)
    p.add_argument("--batch-size", type=int, default=16384)
    args = p.parse_args()

    v1 = load_v1_code()
    df = sample_vessels(load_positions(args.data), args.limit_vessels)
    n_raw = len(df)
    df = clean_v1(df)
    n_kept, n_vessels = len(df), df["MMSI"].nunique()
    print(f"{n_raw:,} positions lues, {n_kept:,} gardées, {n_vessels:,} navires", flush=True)

    raw = v1["extract_trajectories"](df)
    del df
    gc.collect()
    trajs, filled = process_v1(v1, raw)
    del raw
    n_trajs = len(trajs)

    # Même appel que train_eco.py : seuls la longueur et l'ordre de la liste comptent.
    _, rest = train_test_split(list(range(n_trajs)), test_size=0.3, random_state=SEED)
    _, test = train_test_split(rest, test_size=0.5, random_state=SEED)

    # Fichier de la release model-v1 : pickle.load n'est sûr que pour une source connue.
    with open(Path(args.model_dir) / "scaler.pkl", "rb") as f:
        scaler = pickle.load(f)
    ds = v1["AISTrajDataset"]([trajs[i] for i in test], SEQ_IN, SEQ_OUT, scaler=scaler)
    # Dernière minute d'entrée interpolée : un message futur est entré dans l'entrée.
    leaks = np.concatenate([filled[i][SEQ_IN - 1:len(filled[i]) - SEQ_OUT] for i in test])
    if len(leaks) != len(ds):
        raise RuntimeError("Fenêtres désalignées")

    device = torch.device("cuda:0" if torch.cuda.is_available() else "cpu")
    ckpt = torch.load(Path(args.model_dir) / "best_model.pth", map_location=device, weights_only=True)
    model = v1["ImprovedLSTMTransformer"]().to(device)
    model.load_state_dict(ckpt["model_state_dict"])
    model.eval()

    def unscale(t):
        return t[:, :, :2].numpy().astype(np.float64) * scaler.scale_ + scaler.mean_

    track, truth = unscale(ds.X), unscale(ds.Y)
    lat0, lon0 = ds.lat0.numpy(), ds.lon0.numpy()
    predictions = dict(
        model_v1=predict_model(model, ds.X, scaler, device, args.batch_size),
        still=predict_still(track, SEQ_OUT),
        constant_velocity=predict_constant_velocity(track, SEQ_OUT),
    )
    errors = {name: errors_m(pred, truth, lat0, lon0) for name, pred in predictions.items()}
    results = {name: summary(e) for name, e in errors.items()}
    results_clean = {name: summary(e[~leaks]) for name, e in errors.items()}

    ade = results["model_v1"]["ADE_m"]
    matches = None
    if args.source == "v1" and args.limit_vessels is None:
        matches = (abs(ade / V1_LOG["ADE_m"] - 1) <= 0.01
                   and n_trajs == V1_LOG["trajectories"] and len(ds) == V1_LOG["test_windows"])
    report = dict(
        generated=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        source=args.source,
        caveat=CAVEATS[args.source],
        files=[Path(f).name for f in args.data],
        limit_vessels=args.limit_vessels,
        positions_read=n_raw,
        positions_kept=n_kept,
        vessels=int(n_vessels),
        trajectories=n_trajs,
        test_trajectories=len(test),
        test_windows=len(ds),
        input_minutes=SEQ_IN,
        output_minutes=SEQ_OUT,
        constant_velocity_lookback_minutes=5,
        test=results,
        test_windows_with_future_point_in_input=int(leaks.sum()),
        test_without_future_point_in_input=results_clean,
        v1_log=V1_LOG,
        matches_v1_log=matches,
        model_beats_still=ade < results["still"]["ADE_m"],
        model_beats_constant_velocity=ade < results["constant_velocity"]["ADE_m"],
    )
    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(f"\n{len(ds):,} fenêtres de test ({n_trajs:,} trajectoires au total)")
    for name, m in results.items():
        print(f"  {name:18s} ADE {m['ADE_m']:9.1f} m   FDE {m['FDE_m']:9.1f} m")
    print(f"  conforme à train.log : {matches}\n  -> {out}")


if __name__ == "__main__":
    main()
