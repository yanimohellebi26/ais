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
