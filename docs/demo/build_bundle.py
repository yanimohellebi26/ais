"""Assemble le jeu de données de la démo hors ligne (frontend/public/demo/ais-demo.json).

Usage : python -I build_bundle.py <api_ref.json> <db_export.json> <sortie.json>
"""
import json
import sys

ref = json.load(open(sys.argv[1]))
db = json.load(open(sys.argv[2]))

# Navires : réponse de GET /api/v1/vessels, en colonnes pour alléger le fichier.
fields = ["id", "mmsi", "imo", "vesselName", "callSign", "vesselType", "vesselTypeName", "cargoType",
          "cargoTypeName", "length", "width", "draft", "transceiverClass", "baseDateTime", "locked", "country"]
vessels = {k: [v.get(k) for v in ref["vessels"]] for k in fields}

types = [[t["code"], t["description"], t["vesselGroup"]] for t in ref["vesselTypes"]]
countries = [[c["name"], c["alpha2"], c["alpha3"], c["mid"]] for c in ref["countries"]]


def deltas(xs):
    return [xs[0]] + [b - a for a, b in zip(xs, xs[1:])] if xs else []


# Positions en colonnes : identifiants codés en différences, statut par dictionnaire, temps en secondes
# depuis le premier message (décodage dans frontend/src/demo/dataset.ts).
p = db["positions"]
status_dict = sorted({s for s in p["status"] if s is not None})
t0 = min(p["t"])
positions = {
    "id": deltas(p["id"]),
    "vesselId": deltas(p["vesselId"]),
    "t0": t0,
    "t": [t - t0 for t in p["t"]],
    "lon": p["lon"], "lat": p["lat"], "sog": p["sog"], "cog": p["cog"], "heading": p["heading"],
    "statusDict": status_dict,
    "status": [-1 if s is None else status_dict.index(s) for s in p["status"]],
}

bundle = {
    "meta": {
        "source": "NOAA MarineCadastre AIS, 2023-01-04",
        "sample": "2000 navires tirés au hasard (graine 42), un message par 5 minutes, chargés par les pipelines ETL",
        "vessels": len(ref["vessels"]),
        "positions": len(db["positions"]["id"]),
        "trajectories": len(db["trajectories"]),
    },
    "user": ref["user"],
    "vessels": vessels,
    "vesselTypes": types,
    "countries": countries,
    "midCountry": db["midCountry"],
    "positions": positions,
    "trajectories": db["trajectories"],
}
with open(sys.argv[3], "w") as f:
    json.dump(bundle, f, separators=(",", ":"), ensure_ascii=False)
for k, v in bundle.items():
    print(f"{k:14s} {len(json.dumps(v, separators=(',', ':'))):>9}")
