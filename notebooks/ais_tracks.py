"""Fonctions communes aux scripts d'évaluation et d'entraînement (sans PyTorch).

Lecture des fichiers AIS, distances, références « navire immobile » et
« vitesse constante », métriques. Compatible Python 3.9 (serveur eco).
"""
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

EARTH_RADIUS_M = 6_371_000.0
KNOT_MS = 1852 / 3600

# Noms acceptés (NOAA, export de la base, échantillon de la démo) -> nom interne.
COLUMNS = {
    "mmsi": "MMSI",
    "basedatetime": "BaseDateTime",
    "base_date_time": "BaseDateTime",
    "lat": "LAT",
    "lon": "LON",
    "sog": "SOG",
    "cog": "COG",
    "vesseltype": "VesselType",
    "vessel_type_id": "VesselType",
}

VESSEL_GROUPS = ["Cargo", "Tanker", "Passenger", "Fishing", "Tug/Tow", "Pleasure/Sailing", "Other"]


def _read_csv(handle):
    return pd.read_csv(handle, usecols=lambda c: c.lower() in COLUMNS)


def load_positions(paths):
    """Charge un ou plusieurs CSV (ou zip NOAA d'un CSV) dans un seul tableau."""
    frames = []
    for path in map(Path, paths):
        if path.suffix == ".zip":
            with zipfile.ZipFile(path) as archive:
                name = next(n for n in archive.namelist() if n.endswith(".csv"))
                with archive.open(name) as handle:
                    frame = _read_csv(handle)
        else:
            frame = _read_csv(path)
        frames.append(frame.rename(columns=lambda c: COLUMNS[c.lower()]))
    df = pd.concat(frames, ignore_index=True)
    missing = set(COLUMNS.values()) - set(df.columns)
    if missing:
        raise ValueError(f"Colonnes absentes : {sorted(missing)}")
    df["BaseDateTime"] = pd.to_datetime(df["BaseDateTime"])
    return df


def sample_vessels(df, n_vessels, seed=42):
    """Garde n navires tirés au hasard (essais sur petit échantillon)."""
    ids = np.sort(df["MMSI"].unique())
    if n_vessels is None or n_vessels >= len(ids):
        return df
    chosen = np.random.default_rng(seed).choice(ids, size=n_vessels, replace=False)
    return df[df["MMSI"].isin(chosen)]


def vessel_group(vessel_type):
    """Indice dans VESSEL_GROUPS pour chaque code de type AIS."""
    code = np.nan_to_num(np.asarray(vessel_type, dtype=float), nan=0).astype(int)
    group = np.full(code.shape, VESSEL_GROUPS.index("Other"), dtype=np.int64)
    group[(code >= 70) & (code <= 79)] = VESSEL_GROUPS.index("Cargo")
    group[(code >= 80) & (code <= 89)] = VESSEL_GROUPS.index("Tanker")
    group[(code >= 60) & (code <= 69)] = VESSEL_GROUPS.index("Passenger")
    group[code == 30] = VESSEL_GROUPS.index("Fishing")
    group[np.isin(code, [31, 32, 52])] = VESSEL_GROUPS.index("Tug/Tow")
    group[np.isin(code, [36, 37])] = VESSEL_GROUPS.index("Pleasure/Sailing")
    return group


# --- Géométrie ---------------------------------------------------------------

def haversine(lat1, lon1, lat2, lon2):
    """Distance orthodromique en mètres (tableaux acceptés)."""
    phi1, phi2 = np.radians(lat1), np.radians(lat2)
    a = (np.sin((phi2 - phi1) / 2) ** 2
         + np.cos(phi1) * np.cos(phi2) * np.sin(np.radians(np.subtract(lon2, lon1)) / 2) ** 2)
    return 2 * EARTH_RADIUS_M * np.arcsin(np.sqrt(np.clip(a, 0, 1)))


def to_local(lat, lon, lat0, lon0):
    """Plan tangent en (lat0, lon0) : x vers l'est, y vers le nord, en mètres."""
    dlon = (np.subtract(lon, lon0) + 180) % 360 - 180
    x = np.radians(dlon) * EARTH_RADIUS_M * np.cos(np.radians(lat0))
    y = np.radians(np.subtract(lat, lat0)) * EARTH_RADIUS_M
    return x, y


def from_local(x, y, lat0, lon0):
    """Inverse exact de to_local."""
    lat = lat0 + np.degrees(np.divide(y, EARTH_RADIUS_M))
    lon = lon0 + np.degrees(np.divide(x, EARTH_RADIUS_M * np.cos(np.radians(lat0))))
    return lat, lon


def speed_knots(lat, lon, seconds):
    """Vitesse recalculée entre positions successives, en nœuds."""
    lat, lon = np.asarray(lat), np.asarray(lon)
    return haversine(lat[:-1], lon[:-1], lat[1:], lon[1:]) / np.diff(seconds) / KNOT_MS


# --- Références --------------------------------------------------------------

def predict_still(track, n_out):
    """Le navire reste à sa dernière position. track : (N, T, 2) -> (N, n_out, 2)."""
    return np.repeat(track[:, -1:, :], n_out, axis=1)


def predict_constant_velocity(track, n_out, lookback=5):
    """Prolonge le déplacement moyen des `lookback` derniers pas d'une minute."""
    velocity = (track[:, -1, :] - track[:, -1 - lookback, :]) / lookback
    steps = np.arange(1, n_out + 1, dtype=track.dtype)[None, :, None]
    return track[:, -1:, :] + steps * velocity[:, None, :]


def displacement_metrics(errors, valid, horizons):
    """ADE et FDE par horizon (minutes) à partir d'erreurs (N, T) en mètres.

    L'ADE est la moyenne, sur les fenêtres, de l'erreur moyenne aux minutes
    valides jusqu'à l'horizon ; le FDE est l'erreur à la minute de l'horizon.
    """
    out = {}
    for h in horizons:
        keep = valid[:, h - 1]
        if not keep.any():
            out[str(h)] = {"ADE_m": None, "FDE_m": None, "windows": 0}
            continue
        ok = valid[keep, :h]
        ade = np.where(ok, errors[keep, :h], 0).sum(axis=1) / ok.sum(axis=1)
        out[str(h)] = {
            "ADE_m": round(float(ade.mean()), 1),
            "FDE_m": round(float(errors[keep, h - 1].mean()), 1),
            "windows": int(keep.sum()),
        }
    return out


# --- Fenêtres de prédiction (version 2) --------------------------------------

def clean_positions(df, max_speed=60.0, max_gap=600):
    """Filtre les messages invalides et numérote les segments (trou > max_gap secondes).

    Les navires lents sont gardés ici : les retirer créerait des trous artificiels.
    Un point isolé qui suppose plus de max_speed nœuds avant et après est retiré.
    """
    df = df.dropna(subset=["MMSI", "BaseDateTime", "LAT", "LON", "SOG", "COG"])
    df = df[df["LAT"].between(-90, 90) & df["LON"].between(-180, 180)
            & df["SOG"].between(0, 50) & df["COG"].between(0, 360)
            & df["MMSI"].between(201_000_000, 775_999_999)]
    df = df.sort_values(["MMSI", "BaseDateTime"]).drop_duplicates(["MMSI", "BaseDateTime"])

    def new_segment(frame):
        gap = frame["BaseDateTime"].diff().dt.total_seconds().to_numpy()
        return (frame["MMSI"].diff().ne(0).to_numpy()) | (gap > max_gap)

    start = new_segment(df)
    seconds = df["BaseDateTime"].astype("datetime64[ns]").astype("int64").to_numpy() / 1e9
    fast = np.zeros(len(df), dtype=bool)  # fast[i] : saut impossible entre i-1 et i
    if len(df) > 1:
        lat, lon = df["LAT"].to_numpy(), df["LON"].to_numpy()
        with np.errstate(divide="ignore", invalid="ignore"):
            fast[1:] = speed_knots(lat, lon, seconds) > max_speed
    fast &= ~start
    df = df[~(fast & np.append(fast[1:], False))].copy()
    df["segment"] = np.cumsum(new_segment(df))
    return df


def split_vessels(mmsi, seed=42, fractions=(0.70, 0.15)):
    """Répartit les navires (et non les trajectoires) entre train, val et test."""
    ids = np.random.default_rng(seed).permutation(np.sort(np.unique(mmsi)))
    a = round(fractions[0] * len(ids))
    b = a + round(fractions[1] * len(ids))
    return dict(train=np.sort(ids[:a]), val=np.sort(ids[a:b]), test=np.sort(ids[b:]))


def _segment_windows(t, lat, lon, sog, sin_cog, cos_cog, n_in, n_out, stride, max_gap, min_speed,
                     required):
    """Fenêtres d'un segment, ancrées sur de vrais messages (voir build_windows)."""
    ready = np.flatnonzero((t - t[0] >= (n_in - 1) * 60) & (t[-1] - t >= n_out * 60))
    if not len(ready):
        return None
    _, first = np.unique((t[ready] // stride).astype(np.int64), return_index=True)
    anchor = ready[first]
    last = len(t) - 1

    def interpolate(grid, right_limit):
        left = np.searchsorted(t, grid, side="right") - 1
        right = np.minimum(left + 1, right_limit)
        gap = t[right] - t[left]
        w = np.divide(grid - t[left], gap, out=np.zeros_like(grid), where=gap > 0)
        exact = grid == t[left]
        return left, np.where(exact, 0, gap), lambda v: v[left] + w * (v[right] - v[left])

    # Entrée : l'encadrement ne dépasse jamais l'ancre, donc aucun message futur.
    past = t[anchor][:, None] + 60.0 * np.arange(-(n_in - 1), 1)
    _, gap_in, at_in = interpolate(past, anchor[:, None])
    # Cible : une minute encadrée par l'ancre et un message futur est masquée.
    future = t[anchor][:, None] + 60.0 * np.arange(1, n_out + 1)
    left, gap_out, at_out = interpolate(future, last)
    valid = (left > anchor[:, None]) & (gap_out <= max_gap)

    speed = at_in(sog)
    keep = ((gap_in <= max_gap).all(axis=1) & (speed.mean(axis=1) >= min_speed)
            & valid[:, required].all(axis=1))
    if not keep.any():
        return None
    lat0, lon0 = lat[anchor], lon[anchor]
    track = np.stack(to_local(at_in(lat), at_in(lon), lat0[:, None], lon0[:, None]), axis=-1)
    target = np.stack(to_local(at_out(lat), at_out(lon), lat0[:, None], lon0[:, None]), axis=-1)
    target[~valid] = 0
    course = np.stack([at_in(sin_cog), at_in(cos_cog)], axis=-1)
    return dict(t0=t[anchor][keep], lat0=lat0[keep], lon0=lon0[keep],
                track=track[keep].astype(np.float32), sog=speed[keep].astype(np.float32),
                course=course[keep].astype(np.float32), target=target[keep].astype(np.float32),
                valid=valid[keep])


def build_windows(df, n_in=20, n_out=60, stride=300, max_gap=180, min_speed=2.0,
                  horizons=(10, 30, 60)):
    """Fenêtres à la minute, en mètres autour du dernier point observé.

    - chaque fenêtre est ancrée sur un message réel, au plus une par tranche de `stride` secondes ;
    - l'entrée n'interpole qu'entre messages passés, la cible qu'entre messages futurs :
      les minutes à cheval sont masquées (`valid`) ;
    - un encadrement de plus de `max_gap` secondes masque la minute (cible) ou rejette
      la fenêtre (entrée) ; les minutes des horizons mesurés doivent être valides ;
    - la vitesse minimale porte sur l'entrée seule.
    """
    required = [h - 1 for h in horizons]
    seconds = df["BaseDateTime"].astype("datetime64[ns]").astype("int64").to_numpy() / 1e9
    lat, lon, sog = (df[c].to_numpy(dtype=float) for c in ("LAT", "LON", "SOG"))
    cog = np.radians(df["COG"].to_numpy(dtype=float))
    mmsi, group = df["MMSI"].to_numpy(), vessel_group(df["VesselType"])
    segment = df["segment"].to_numpy()
    bounds = np.flatnonzero(np.diff(segment, prepend=-1, append=-1))
    parts = []
    for a, b in zip(bounds[:-1], bounds[1:]):
        if seconds[b - 1] - seconds[a] < (n_in - 1 + n_out) * 60:
            continue
        s = slice(a, b)
        part = _segment_windows(seconds[s], lat[s], np.unwrap(lon[s], period=360), sog[s],
                                np.sin(cog[s]), np.cos(cog[s]), n_in, n_out, stride, max_gap,
                                min_speed, required)
        if part is not None:
            n = len(part["t0"])
            part["mmsi"] = np.full(n, mmsi[a])
            part["group"] = np.full(n, group[a])
            parts.append(part)
    if not parts:
        raise ValueError("Aucune fenêtre exploitable")
    return {k: np.concatenate([p[k] for p in parts]) for k in parts[0]}


def predict_last_report(windows, n_out):
    """Prolonge la vitesse et le cap du dernier message (SOG, COG)."""
    course = windows["course"][:, -1]
    course = course / np.maximum(np.linalg.norm(course, axis=1, keepdims=True), 1e-6)
    velocity = windows["sog"][:, -1:] * KNOT_MS * 60 * course
    return np.arange(1, n_out + 1, dtype=np.float32)[None, :, None] * velocity[:, None, :]


def rotate(xy, angle, inverse=False):
    """Tourne (N, T, 2) pour amener la direction `angle` (N,) sur l'axe x, ou l'inverse."""
    c, s = np.cos(angle)[:, None], np.sin(angle)[:, None]
    if inverse:
        s = -s
    return np.stack([c * xy[..., 0] + s * xy[..., 1], -s * xy[..., 0] + c * xy[..., 1]], axis=-1)


def model_inputs(windows, n_out=60):
    """Variables du modèle v2, dans un repère aligné sur la vitesse récente.

    Renvoie (variables (N, T, 7), angle (N,), prédiction à vitesse constante (N, n_out, 2)).
    Le modèle apprend l'écart à cette prédiction.
    """
    track = windows["track"]
    constant = predict_constant_velocity(track, n_out)
    angle = np.arctan2(constant[:, 0, 1], constant[:, 0, 0])
    xy = rotate(track, angle)
    step = np.diff(xy, axis=1, prepend=xy[:, :1])
    step[:, 0] = step[:, 1]
    course = rotate(windows["course"], angle)  # (est, nord), comme les positions
    features = np.concatenate([xy, step, windows["sog"][..., None], course], axis=-1)
    return features.astype(np.float32), angle, constant


def errors_from_local(pred, windows):
    """Erreur haversine (N, T) entre positions locales prédites et réelles."""
    lat0, lon0 = windows["lat0"][:, None], windows["lon0"][:, None]
    a = from_local(pred[..., 0].astype(np.float64), pred[..., 1].astype(np.float64), lat0, lon0)
    target = windows["target"].astype(np.float64)
    b = from_local(target[..., 0], target[..., 1], lat0, lon0)
    return haversine(*a, *b)
