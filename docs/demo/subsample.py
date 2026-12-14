"""Extrait un échantillon reproductible d'un fichier journalier NOAA AIS.

Usage : python -I subsample.py <zip NOAA> <csv de sortie> [nb_navires] [minutes]

- tire au hasard (graine 42) des navires ayant au moins 30 messages dans la journée ;
- garde le premier message de chaque navire par tranche de `minutes` (5 par défaut) ;
- renomme l'en-tête dans le format attendu par l'ETL (snake_case).

La démo publiée utilise AIS_2023_01_04.zip, 2000 navires, 5 minutes.
"""
import sys
import zipfile

import numpy as np
import pandas as pd

src, out = sys.argv[1], sys.argv[2]
n_vessels = int(sys.argv[3]) if len(sys.argv) > 3 else 2000
every = int(sys.argv[4]) if len(sys.argv) > 4 else 5

HEADER = ["mmsi", "base_date_time", "lat", "lon", "sog", "cog", "heading", "vessel_name", "imo",
          "call_sign", "vessel_type_id", "status", "length", "width", "draft", "cargo_type_id",
          "transceiver_class"]

with zipfile.ZipFile(src) as z:
    name = [n for n in z.namelist() if n.endswith(".csv")][0]

    counts = pd.Series(dtype="int64")
    with z.open(name) as f:
        for chunk in pd.read_csv(f, usecols=["MMSI"], chunksize=1_000_000):
            counts = counts.add(chunk["MMSI"].value_counts(), fill_value=0)
    eligible = np.sort(counts[counts >= 30].index.to_numpy())
    rng = np.random.default_rng(42)
    chosen = set(rng.choice(eligible, size=min(n_vessels, len(eligible)), replace=False).tolist())
    print(f"navires : {len(counts)} au total, {len(eligible)} éligibles, {len(chosen)} retenus")

    parts = []
    with z.open(name) as f:
        for chunk in pd.read_csv(f, chunksize=1_000_000, dtype=str):
            parts.append(chunk[chunk["MMSI"].astype("int64").isin(chosen)])
    df = pd.concat(parts, ignore_index=True)

df.columns = HEADER
t = pd.to_datetime(df["base_date_time"])
df["_bucket"] = (t.dt.hour * 60 + t.dt.minute) // every
df = df.sort_values(["mmsi", "base_date_time"]).drop_duplicates(["mmsi", "_bucket"]).drop(columns="_bucket")
df.to_csv(out, index=False)
print(f"lignes écrites : {len(df)} -> {out}")
