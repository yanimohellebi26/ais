#!/usr/bin/env python3
"""Prépare frontend/public/demo/model.json : les prédictions du modèle v2 pour la carte de la démo.

    python docs/demo/build_predictions.py

Reprend sans choisir les 50 fenêtres de notebooks/results/demo-predictions.json (tirées au hasard
parmi des navires absents de l'entraînement), y met le numéro du navire dans la démo, et ajoute
l'erreur mesurée sur tout le jour de test (notebooks/results/v2_report.json).
"""
import json
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RESULTS = ROOT / "notebooks" / "results"
DEMO = ROOT / "frontend" / "public" / "demo"
HORIZONS = (10, 30, 60)


def main():
    predictions = json.loads((RESULTS / "demo-predictions.json").read_text(encoding="utf-8"))
    report = json.loads((RESULTS / "v2_report.json").read_text(encoding="utf-8"))
    vessels = json.loads((DEMO / "ais-demo.json").read_text(encoding="utf-8"))["vessels"]
    day = json.loads((DEMO / "replay.json").read_text(encoding="utf-8"))["meta"]["t0"]
    ids = dict(zip(vessels["mmsi"], vessels["id"]))

    windows = [{
        "vesselId": ids[str(w["mmsi"])],
        "t0": round(datetime.fromisoformat(w["t0"].replace("Z", "+00:00")).timestamp()) - day,
        "observed": w["observed"], "actual": w["actual"],
        "model": w["model"], "constant": w["constant_velocity"],
    } for w in predictions["windows"]]

    def errors(name):
        return [report["test"][name]["all"][str(h)]["FDE_m"] for h in HORIZONS]

    out = {
        "test": {
            "day": report["test_day"], "vessels": report["vessels"]["test"],
            "windows": report["windows"]["test"], "horizons": list(HORIZONS),
            "model": errors("model_v2"), "constant": errors("constant_velocity"),
            "last": errors("last_sog_cog"),
        },
        "windows": sorted(windows, key=lambda w: w["vesselId"]),
    }
    path = DEMO / "model.json"
    path.write_text(json.dumps(out, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{path.relative_to(ROOT)} : {len(windows)} fenêtres, {path.stat().st_size // 1024} Ko")


if __name__ == "__main__":
    main()
