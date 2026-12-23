"""Construit la relecture de la journée (frontend/public/demo/replay.json) depuis l'échantillon brut.

Usage : python -I build_replay.py <échantillon 5 min.csv> <ais-demo.json> <sortie.json>

L'échantillon est celui de subsample.py : au plus un message par navire et par tranche de 5 minutes.
Les positions d'ais-demo.json ne suffisent pas : le pipeline ETL retire les petits déplacements, donc un
navire amarré qui émet toute la journée n'y garde souvent qu'une position.

Pour chaque navire :
- un message qui impose plus de 60 nœuds depuis le précédent est écarté (position aberrante) ;
- une suite de messages sans trou (MAX_GAP) et à moins de HOLD_M du premier est réduite à ses deux
  extrémités, marquées « tenues » : le navire a émis sans bouger ;
- tous les autres messages sont gardés tels quels. Les trous restent des trous : c'est le navigateur qui
  n'interpole pas au-delà de MAX_GAP (frontend/src/replay/tracks.ts).
"""
import csv
import json
import math
import sys
from datetime import datetime, timezone

MAX_GAP = 12 * 60  # secondes ; un message par tranche de 5 min laisse jusqu'à 10 min entre deux messages
HOLD_M = 60
MAX_KNOTS = 60

src, bundle_path, out = sys.argv[1:4]
bundle = json.load(open(bundle_path))
id_of = dict(zip(bundle["vessels"]["mmsi"], bundle["vessels"]["id"]))
T0 = int(datetime(2023, 1, 4, tzinfo=timezone.utc).timestamp())


def meters(a, b):
    la1, la2 = math.radians(a[2]), math.radians(b[2])
    h = (math.sin((la2 - la1) / 2) ** 2
         + math.cos(la1) * math.cos(la2) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2)
    return 2 * 6371000 * math.asin(math.sqrt(h))


tracks, read, dropped = {}, 0, 0
with open(src, newline="") as f:
    for r in csv.DictReader(f):
        vid = id_of.get(r["mmsi"])
        if vid is None:
            continue
        read += 1
        t = int(datetime.fromisoformat(r["base_date_time"]).replace(tzinfo=timezone.utc).timestamp()) - T0
        # sog 102.3 et cog 360 veulent dire « non disponible » dans la norme AIS.
        sog = float(r["sog"]) if r["sog"] else None
        cog = float(r["cog"]) if r["cog"] else None
        hdg = float(r["heading"]) if r["heading"] else None
        m = (t, round(float(r["lon"]), 5), round(float(r["lat"]), 5),
             None if sog is None or sog >= 102 else sog,
             None if cog is None or not 0 <= cog < 360 else cog,
             None if hdg is None or not 0 <= hdg < 360 else round(hdg))
        track = tracks.setdefault(vid, [])
        if track:
            dt = t - track[-1][0]
            if dt <= 0 or meters(track[-1], m) > MAX_KNOTS * 0.514444 * dt + 200:
                dropped += 1
                continue
        track.append(m)

vessels, kept = [], 0
for vid in sorted(tracks):
    pts, rows, i = tracks[vid], [], 0
    while i < len(pts):
        j = i
        while (j + 1 < len(pts) and pts[j + 1][0] - pts[j][0] <= MAX_GAP
               and meters(pts[i], pts[j + 1]) <= HOLD_M):
            j += 1
        if j - i >= 2:
            rows += [(*pts[i], 1), (*pts[j], 0)]
        else:
            rows += [(*p, 0) for p in pts[i:j + 1]]
        i = j + 1
    kept += len(rows)
    flat, prev = [], (0, 0, 0)
    for t, lon, lat, sog, cog, hdg, held in rows:
        x, y = round(lon * 1e5), round(lat * 1e5)
        flat += [t - prev[0], x - prev[1], y - prev[2], -1 if sog is None else round(sog * 10),
                 -1 if cog is None else round(cog * 10), -1 if hdg is None else hdg, held]
        prev = (t, x, y)
    vessels.append([vid, flat])

meta = {"source": "NOAA MarineCadastre AIS, 2023-01-04", "t0": T0, "maxGap": MAX_GAP, "holdMeters": HOLD_M,
        "messages": read - dropped, "dropped": dropped, "points": kept, "vessels": len(vessels)}
with open(out, "w") as f:
    json.dump({"meta": meta, "vessels": vessels}, f, separators=(",", ":"))
print(meta)
