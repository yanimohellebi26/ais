"""Sondes et noms de la carte marine (frontend/public/chart/soundings.json et labels.json).

Usage : python -I build_chart.py <dossier geo> <dossier de sortie>
Le dossier geo contient les tuiles tiles/<x>_<y>.png et les GeoJSON Natural Earth (voir README.md).
"""
import json
import math
import os
import sys
from collections import Counter

import numpy as np
from PIL import Image

geo, out = sys.argv[1], sys.argv[2]
Z, X0, X1, Y0, Y1 = 5, 0, 11, 9, 14
SIZE = 256


def load(name):
    return json.load(open(os.path.join(geo, name)))["features"]


# Altitudes en mètres : tuiles « terrarium » (ETOPO1 en mer), une mosaïque Mercator au zoom 5.
rows = []
for y in range(Y0, Y1 + 1):
    row = []
    for x in range(X0, X1 + 1):
        a = np.asarray(Image.open(f"{geo}/tiles/{x}_{y}.png").convert("RGB")).astype("float64")
        row.append(a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768)
    rows.append(np.hstack(row))
elev = np.vstack(rows)
H, W = elev.shape
world = SIZE * 2 ** Z


def lonlat(px, py):
    lon = (px + X0 * SIZE + 0.5) / world * 360 - 180
    n = math.pi * (1 - 2 * (py + Y0 * SIZE + 0.5) / world)
    return lon, math.degrees(math.atan(math.sinh(n)))


def pixel(lon, lat):
    x = (lon + 180) / 360 * world - X0 * SIZE
    s = math.asinh(math.tan(math.radians(lat)))
    return int(x), int((1 - s / math.pi) / 2 * world - Y0 * SIZE)


# Une sonde par case, à un endroit tiré au hasard dans la case (graine fixe), pour ne pas dessiner une grille.
# Trois rangs : le rang 0 suffit de loin, le rang 2 n'apparaît que de près.
rng = np.random.default_rng(4)
soundings, taken = [], np.zeros_like(elev, dtype=bool)
for rank, step in enumerate((56, 28, 17)):
    for cy in range(0, H - step, step):
        for cx in range(0, W - step, step):
            if taken[cy:cy + step, cx:cx + step].any():
                continue
            px, py = cx + int(rng.integers(step)), cy + int(rng.integers(step))
            # En mer pour de bon : les pixels voisins aussi (écarte rivières, lagunes et terres sous le niveau 0).
            around = elev[max(0, py - 2):py + 3, max(0, px - 2):px + 3]
            if around.max() > -4:
                continue
            taken[py, px] = True
            lon, lat = lonlat(px, py)
            depth = -elev[py, px]
            depth = round(depth) if depth < 200 else round(depth / 10) * 10
            soundings.append([round(lon, 2), round(lat, 2), int(depth), rank])
def points(name, items):
    features = [{"type": "Feature", "properties": p, "geometry": {"type": "Point", "coordinates": c}} for p, c in items]
    with open(f"{out}/{name}.json", "w") as f:
        json.dump({"type": "FeatureCollection", "features": features}, f, separators=(",", ":"), ensure_ascii=False)


points("soundings", [({"depth": d, "rank": r}, [lon, lat]) for lon, lat, d, r in soundings])

# Noms : la mer en italique, la terre en romain. Une carte marine ne nomme que les villes proches de l'eau.
water_near = elev < -1
labels = []
for f in load("ne_10m_populated_places_simple.geojson"):
    p, (lon, lat) = f["properties"], f["geometry"]["coordinates"]
    if not (-179 < lon < -52 and 15 < lat < 59) or p["scalerank"] > 7:
        continue
    px, py = pixel(lon, lat)
    r = 9
    if not water_near[max(0, py - r):py + r, max(0, px - r):px + r].any():
        lakes = -93 < lon < -76 and 41 < lat < 49  # Grands Lacs : altitude positive, mais navigués
        if not lakes:
            continue
    labels.append({"n": p["name"], "k": "town", "r": int(p["scalerank"]), "c": [round(lon, 3), round(lat, 3)]})


def ring_area(ring):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:]))) / 2


ENGLISH = {"Golfo de California": "Gulf of California", "Bahía de Campeche": "Bay of Campeche",
           "Golfo de Tehuantepec": "Gulf of Tehuantepec"}
for f in load("ne_10m_geography_marine_polys.geojson"):
    p, g = f["properties"], f["geometry"]
    polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
    ring = max((q[0] for q in polys), key=ring_area)
    lon = sum(c[0] for c in ring) / len(ring)
    lat = sum(c[1] for c in ring) / len(ring)
    if not (-179 < lon < -45 and 10 < lat < 62) or not p["name"]:
        continue
    if p["name"] == "North Pacific Ocean":  # le milieu de son contour tombe à terre
        lon, lat = -124.5, 29.5
    name = ENGLISH.get(p["name"], p["name"])
    name = name.title() if name.isupper() else name
    labels.append({"n": name, "k": "sea", "r": int(p["scalerank"]), "c": [round(lon, 3), round(lat, 3)]})
for name, c in {"Lake Superior": [-87.6, 47.7], "Lake Michigan": [-87.0, 43.6], "Lake Huron": [-82.4, 44.7],
                "Lake Erie": [-81.2, 42.2], "Lake Ontario": [-77.9, 43.6]}.items():
    labels.append({"n": name, "k": "sea", "r": 3, "c": c})
points("labels", [({"name": q["n"], "kind": q["k"], "rank": q["r"]}, q["c"]) for q in labels])
print(len(soundings), "sondes,", len(labels), "noms")


# Traits de côte, fonds de plus de 200 m, Grands Lacs et frontières : Douglas-Peucker, fin dans les eaux
# américaines et grossier ailleurs, pour que le fond de carte tienne dans le dépôt.
def in_region(xy):
    x, y = xy[:, 0], xy[:, 1]
    return ((x < -52) & (y > 10) & (y < 62)) | ((x > 140) & (x < 150) & (y > 10) & (y < 18))


def simplify(ring, tol_km):
    xy = np.asarray(ring, dtype="float64")[:, :2]
    if len(xy) < 5:
        return xy
    k = np.cos(np.radians(np.clip(xy[:, 1], -80, 80)))
    p = np.column_stack([xy[:, 0] * k, xy[:, 1]]) * 111.2
    w = np.where(in_region(xy), 1.0, 0.12)
    keep = np.zeros(len(xy), dtype=bool)
    mid = len(xy) // 2 if np.allclose(xy[0], xy[-1]) else len(xy) - 1
    keep[[0, mid, len(xy) - 1]] = True
    stack = [(0, mid), (mid, len(xy) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        d = p[b] - p[a]
        q = p[a + 1:b] - p[a]
        n = math.hypot(*d)
        dist = np.hypot(q[:, 0], q[:, 1]) if n < 1e-9 else np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / n
        dist = dist * w[a + 1:b]
        i = int(dist.argmax())
        if dist[i] > tol_km:
            m = a + 1 + i
            keep[m] = True
            stack += [(a, m), (m, b)]
    return xy[keep]


def rounded(xy):
    return [[round(float(x), 3), round(float(y), 3)] for x, y in xy]


def big_enough(ring, km2):
    xy = np.asarray(ring, dtype="float64")
    k = math.cos(math.radians(min(80, abs(xy[:, 1].mean()))))
    limit = km2 if in_region(xy[:1])[0] else km2 * 60
    return ring_area(ring) * k * 111.2 ** 2 >= limit


def polygons(name, tol_km, km2, keep=lambda p: True):
    coords = []
    for f in load(name):
        if not keep(f["properties"]):
            continue
        g = f["geometry"]
        for poly in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
            if not big_enough(poly[0], km2):
                continue
            rings = [simplify(r, tol_km) for r in poly if r is poly[0] or big_enough(r, km2)]
            rings = [rounded(r) for r in rings if len(r) >= 4]
            if rings:
                coords.append(rings)
    return {"type": "MultiPolygon", "coordinates": coords}


def lines(names, tol_km):
    coords = []
    for name in names:
        for f in load(name):
            g = f["geometry"]
            for line in (g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]):
                if in_region(np.asarray(line, dtype="float64")[:, :2]).any():
                    coords.append(rounded(simplify(line, tol_km)))
    return {"type": "MultiLineString", "coordinates": coords}


def contour(multipolygon):
    """Ligne des 200 m sans les coutures : Natural Earth coupe le large en morceaux jointifs, et une arête
    présente dans deux morceaux n'est pas un relief."""
    def edge(a, b):
        return frozenset((tuple(a), tuple(b)))

    rings = [r for poly in multipolygon["coordinates"] for r in poly]
    edges = Counter(edge(a, b) for r in rings for a, b in zip(r, r[1:]))
    coords = []
    for r in rings:
        line = [r[0]]
        for a, b in zip(r, r[1:]):
            if edges[edge(a, b)] == 1:
                line.append(b)
                continue
            if len(line) > 1:
                coords.append(line)
            line = [b]
        if len(line) > 1:
            coords.append(line)
    return {"type": "MultiLineString", "coordinates": coords}


def write(name, geometry):
    path = f"{out}/{name}.json"
    json.dump({"type": "Feature", "properties": {}, "geometry": geometry}, open(path, "w"), separators=(",", ":"))
    print(name, os.path.getsize(path) // 1024, "Ko")


GREAT_LAKES = ("Lake Superior", "Lake Michigan", "Lake Huron", "Lake Erie", "Lake Ontario", "Lake Saint Clair",
               "Lake St. Clair", "Lake Champlain", "Lake Pontchartrain")
write("land", polygons("ne_10m_land.geojson", 0.6, 2))
deep = polygons("ne_10m_bathymetry_K_200.geojson", 1.5, 150)
write("deep", deep)
write("contour", contour(deep))
write("lakes", polygons("ne_10m_lakes.geojson", 0.5, 5, lambda p: p["name"] in GREAT_LAKES))
write("borders", lines(["ne_50m_admin_0_boundary_lines_land.geojson",
                        "ne_50m_admin_1_states_provinces_lines.geojson"], 1.5))
