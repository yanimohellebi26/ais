#!/usr/bin/env python3
"""Entraînement v2 de la prédiction de trajectoire, avec références mesurées à côté.

Différences avec train_eco.py :
- distances locales (haversine, plan tangent) au lieu de la projection UTM zone 31 ;
- positions relatives au dernier point observé, repère aligné sur la vitesse récente ;
- le réseau prédit l'écart à la vitesse constante (sortie nulle = vitesse constante) ;
- découpage par navire (MMSI), dernier jour réservé au test ;
- aucune interpolation à cheval sur l'entrée et la cible ;
- point de contrôle choisi sur l'ADE de validation à 60 minutes.

Le rapport JSON donne l'ADE et le FDE à 10, 30 et 60 minutes, par type de navire, pour le
modèle et les références sur les mêmes fenêtres, que le modèle les batte ou non.

    python -u train_eco_v2.py --data ais_data.csv --output-dir eco_output_v2
"""
import argparse
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import torch
from torch import nn

from ais_tracks import (VESSEL_GROUPS, build_windows, clean_positions, displacement_metrics,
                        errors_from_local, load_positions, model_inputs, predict_constant_velocity,
                        predict_last_report, predict_still, rotate, sample_vessels, split_vessels)

N_IN, N_OUT = 20, 60
HORIZONS = (10, 30, 60)


class TrajectoryModel(nn.Module):
    """Encodeur Transformer sur 20 minutes ; renvoie l'écart normalisé à la vitesse constante."""

    def __init__(self, n_features=7, hidden=256, layers=4, heads=8, dropout=0.1,
                 n_groups=len(VESSEL_GROUPS)):
        super().__init__()
        self.project = nn.Linear(n_features, hidden)
        self.position = nn.Parameter(torch.randn(1, N_IN, hidden) * 0.02)
        self.group = nn.Embedding(n_groups, hidden)
        layer = nn.TransformerEncoderLayer(hidden, heads, hidden * 4, dropout, activation="gelu",
                                           batch_first=True, norm_first=True)
        self.encoder = nn.TransformerEncoder(layer, layers, enable_nested_tensor=False)
        self.head = nn.Sequential(nn.LayerNorm(hidden), nn.Linear(hidden, hidden), nn.GELU(),
                                  nn.Linear(hidden, N_OUT * 2))
        # Départ exactement sur la vitesse constante.
        nn.init.zeros_(self.head[-1].weight)
        nn.init.zeros_(self.head[-1].bias)

    def forward(self, features, group):
        h = self.project(features) + self.position + self.group(group)[:, None]
        return self.head(self.encoder(h)[:, -1]).view(-1, N_OUT, 2)


def predict(model, windows, stats, device, batch_size=8192):
    """Positions prédites (N, 60, 2), en mètres autour du dernier point observé."""
    features, angle, constant = model_inputs(windows, N_OUT)
    features = (features - np.asarray(stats["mean"], np.float32)) / np.asarray(stats["std"], np.float32)
    out = []
    model.eval()
    with torch.no_grad():
        for i in range(0, len(features), batch_size):
            x = torch.from_numpy(features[i:i + batch_size]).to(device)
            g = torch.from_numpy(windows["group"][i:i + batch_size]).to(device)
            out.append(model(x, g).float().cpu().numpy())
    residual = np.concatenate(out) * np.asarray(stats["residual_scale"], np.float32)[None, :, None]
    return constant + rotate(residual, angle, inverse=True)


def load_checkpoint(path, device="cpu"):
    ckpt = torch.load(path, map_location=device, weights_only=True)
    model = TrajectoryModel(**ckpt["model_args"]).to(device)
    model.load_state_dict(ckpt["model"])
    return model, ckpt["stats"]


def training_tensors(windows, stats, device):
    features, angle, constant = model_inputs(windows, N_OUT)
    features = (features - stats["mean"]) / stats["std"]
    residual = rotate(windows["target"] - constant, angle) / stats["residual_scale"][None, :, None]
    return [torch.from_numpy(np.ascontiguousarray(a)).to(device) for a in
            (features.astype(np.float32), windows["group"], residual.astype(np.float32), windows["valid"])]


def fit_stats(windows):
    """Normalisation calculée sur l'entraînement seul."""
    features, angle, constant = model_inputs(windows, N_OUT)
    residual = np.abs(rotate(windows["target"] - constant, angle)).mean(axis=-1)
    valid = windows["valid"]
    count = np.maximum(valid.sum(axis=0), 1)
    return dict(mean=features.mean(axis=(0, 1)), std=features.std(axis=(0, 1)) + 1e-3,
                residual_scale=(np.where(valid, residual, 0).sum(axis=0) / count + 1.0).astype(np.float32))


def evaluate(predictions, windows):
    """ADE/FDE par méthode, toutes catégories puis par type de navire."""
    report = {}
    for name, pred in predictions.items():
        err = errors_from_local(pred, windows)
        by_group = {}
        for i, group in enumerate(VESSEL_GROUPS):
            rows = windows["group"] == i
            if rows.any():
                by_group[group] = displacement_metrics(err[rows], windows["valid"][rows], HORIZONS)
        report[name] = dict(all=displacement_metrics(err, windows["valid"], HORIZONS), by_type=by_group)
    return report


def references(windows):
    return dict(still=predict_still(windows["track"], N_OUT),
                constant_velocity=predict_constant_velocity(windows["track"], N_OUT),
                last_sog_cog=predict_last_report(windows, N_OUT))


def make_splits(df, seed):
    """Fenêtres train/val avant le dernier jour, test le dernier jour, navires disjoints."""
    last_day = df["BaseDateTime"].max().normalize()
    vessels = split_vessels(df["MMSI"], seed)
    before = df["BaseDateTime"] < last_day
    windows = {}
    for name, ids in vessels.items():
        rows = df["MMSI"].isin(ids) & (~before if name == "test" else before)
        windows[name] = build_windows(df[rows], N_IN, N_OUT, horizons=HORIZONS)
    seen = [set(windows[k]["mmsi"].tolist()) for k in ("train", "val", "test")]
    if seen[0] & seen[1] or seen[0] & seen[2] or seen[1] & seen[2]:
        raise RuntimeError("Un navire figure dans plusieurs jeux")
    return windows, vessels, last_day


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--data", nargs="+", required=True, help="CSV ou zip NOAA, au moins deux jours")
    p.add_argument("--output-dir", default="eco_output_v2")
    p.add_argument("--report", help="rapport JSON (défaut : <output-dir>/report.json)")
    p.add_argument("--epochs", type=int, default=60)
    p.add_argument("--patience", type=int, default=10)
    p.add_argument("--batch-size", type=int, default=4096)
    p.add_argument("--lr", type=float, default=3e-4)
    p.add_argument("--hidden", type=int, default=256)
    p.add_argument("--layers", type=int, default=4)
    p.add_argument("--heads", type=int, default=8)
    p.add_argument("--dropout", type=float, default=0.1)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--limit-vessels", type=int, help="essai sur n navires")
    args = p.parse_args()

    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    device = torch.device("cuda:0" if torch.cuda.is_available() else "cpu")
    out = Path(args.output_dir)
    out.mkdir(parents=True, exist_ok=True)

    df = sample_vessels(load_positions(args.data), args.limit_vessels, args.seed)
    n_read = len(df)
    df = clean_positions(df)
    n_kept = len(df)
    windows, vessels, last_day = make_splits(df, args.seed)
    del df
    print(f"{n_read:,} positions lues, {n_kept:,} gardées ; test : {last_day:%Y-%m-%d}")
    for name, w in windows.items():
        print(f"  {name:5s} : {len(w['t0']):,} fenêtres, {len(np.unique(w['mmsi'])):,} navires", flush=True)

    stats = fit_stats(windows["train"])
    x, g, y, mask = training_tensors(windows["train"], stats, device)
    plain_stats = {k: v.tolist() for k, v in stats.items()}
    model_args = dict(n_features=x.shape[-1], hidden=args.hidden, layers=args.layers,
                      heads=args.heads, dropout=args.dropout)
    model = TrajectoryModel(**model_args).to(device)
    n_params = sum(q.numel() for q in model.parameters())
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-2)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, args.epochs)
    huber = nn.HuberLoss(reduction="none")
    horizon = str(HORIZONS[-1])

    def val_ade(pred):
        err = errors_from_local(pred, windows["val"])
        return displacement_metrics(err, windows["val"]["valid"], HORIZONS)[horizon]["ADE_m"]

    val_constant = val_ade(predict_constant_velocity(windows["val"]["track"], N_OUT))
    print(f"{n_params:,} paramètres, {device} ; ADE val vitesse constante : {val_constant:.1f} m")

    history, best, best_epoch = [], float("inf"), 0
    start = time.time()
    for epoch in range(1, args.epochs + 1):
        model.train()
        total = 0.0
        order = torch.randperm(len(x), device=device)
        for idx in order.split(args.batch_size):
            optimizer.zero_grad(set_to_none=True)
            with torch.autocast(device.type, dtype=torch.bfloat16, enabled=device.type == "cuda"):
                pred = model(x[idx], g[idx])
            m = mask[idx].unsqueeze(-1)
            loss = (huber(pred.float(), y[idx]) * m).sum() / (2 * m.sum()).clamp(min=1)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            total += loss.item() * len(idx)
        scheduler.step()
        ade = val_ade(predict(model, windows["val"], plain_stats, device))
        history.append(dict(epoch=epoch, train_loss=round(total / len(x), 5), val_ADE_m=ade))
        flag = ""
        if ade < best:
            best, best_epoch, flag = ade, epoch, " *"
            torch.save(dict(model=model.state_dict(), model_args=model_args, stats=plain_stats,
                            epoch=epoch, val_ADE_m=ade), out / "model_v2.pth")
        print(f"E{epoch:3d} perte {total / len(x):.4f} | ADE val {ade:.1f} m | "
              f"{time.time() - start:.0f} s{flag}", flush=True)
        if epoch - best_epoch >= args.patience:
            print(f"Arrêt : pas de progrès depuis l'époque {best_epoch}")
            break

    # Le jeu de test n'est lu qu'ici, une fois le point de contrôle choisi.
    model, saved_stats = load_checkpoint(out / "model_v2.pth", device)
    test = windows["test"]
    results = evaluate(dict(model_v2=predict(model, test, saved_stats, device), **references(test)), test)
    report = dict(
        generated=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        files=[Path(f).name for f in args.data],
        trial=args.limit_vessels is not None,
        config={k: v for k, v in vars(args).items() if k not in ("data", "report", "output_dir")},
        parameters=n_params,
        input_minutes=N_IN, output_minutes=N_OUT, constant_velocity_lookback_minutes=5,
        positions_read=n_read, positions_kept=n_kept,
        test_day=f"{last_day:%Y-%m-%d}",
        windows={k: len(w["t0"]) for k, w in windows.items()},
        vessels={k: len(np.unique(w["mmsi"])) for k, w in windows.items()},
        val_ADE_m=dict(model_v2=best, constant_velocity=val_constant),
        best_epoch=best_epoch, history=history,
        test=results,
        model_beats=dict((ref, {str(h): results["model_v2"]["all"][str(h)]["ADE_m"]
                                < results[ref]["all"][str(h)]["ADE_m"] for h in HORIZONS})
                         for ref in ("still", "constant_velocity", "last_sog_cog")),
        training_minutes=round((time.time() - start) / 60, 1),
    )
    path = Path(args.report) if args.report else out / "report.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    # Navires vus à l'entraînement ou au choix du modèle : à exclure de la démo (P3).
    excluded = np.concatenate([vessels["train"], vessels["val"]]).tolist()
    (out / "excluded_mmsi.json").write_text(json.dumps(sorted(excluded)), encoding="utf-8")

    print(f"\nTest ({len(test['t0']):,} fenêtres)   " + "".join(f"ADE/FDE {h} min".rjust(20) for h in HORIZONS))
    for name, r in results.items():
        print(f"  {name:20s}" + "".join(
            f"{r['all'][str(h)]['ADE_m']:.0f} / {r['all'][str(h)]['FDE_m']:.0f} m".rjust(20) for h in HORIZONS))
    print(f"-> {path}")


if __name__ == "__main__":
    main()
