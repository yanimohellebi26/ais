"""Tests des distances, du fenêtrage et des références (sans données externes ni GPU)."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from ais_tracks import (KNOT_MS, build_windows, clean_positions, displacement_metrics,  # noqa: E402
                        errors_from_local, from_local, haversine, load_positions, model_inputs,
                        predict_constant_velocity, predict_last_report, predict_still, rotate,
                        speed_knots, split_vessels, to_local)


def straight_track(mmsi=366000001, lat=29.0, lon=-94.0, knots=12.0, course=60.0, minutes=180,
                   every=70, start="2024-01-01"):
    """Navire à vitesse et cap constants, un message toutes les `every` secondes."""
    t = np.arange(0, minutes * 60, every, dtype=float)
    d = knots * KNOT_MS * t
    rad = np.radians(course)
    lats, lons = from_local(d * np.sin(rad), d * np.cos(rad), lat, lon)
    return pd.DataFrame({"MMSI": mmsi, "BaseDateTime": pd.Timestamp(start) + pd.to_timedelta(t, unit="s"),
                         "LAT": lats, "LON": lons, "SOG": knots, "COG": course, "VesselType": 70})


def test_recomputed_speed_matches_sog_on_a_real_us_track():
    track = json.loads((HERE / "noaa_track.json").read_text(encoding="utf-8"))
    seconds = pd.to_datetime(pd.Series(track["time"])).astype("datetime64[ns]").astype("int64") / 1e9
    speed = speed_knots(track["lat"], track["lon"], seconds.to_numpy())
    assert np.median(speed) == pytest.approx(np.median(track["sog"]), rel=0.05)
    assert speed.mean() == pytest.approx(np.mean(track["sog"]), rel=0.05)


@pytest.mark.parametrize("lat, lon", [(29.0, -94.0), (47.5, -123.0), (59.0, -152.0), (21.0, -158.0)])
def test_recomputed_speed_matches_sog_across_us_waters(lat, lon):
    df = straight_track(lat=lat, lon=lon, minutes=30)
    seconds = (df["BaseDateTime"] - df["BaseDateTime"].iloc[0]).dt.total_seconds().to_numpy()
    assert speed_knots(df["LAT"], df["LON"], seconds) == pytest.approx(12.0, rel=0.05)


def test_utm_zone_31_overestimates_distances_in_us_waters():
    """Le défaut de train_eco.py (Proj(proj="utm", zone=31)), documenté par un test."""
    pyproj = pytest.importorskip("pyproj")
    df = straight_track(minutes=30)
    x, y = pyproj.Proj(proj="utm", zone=31, ellps="WGS84")(df["LON"].values, df["LAT"].values)
    true = haversine(df["LAT"].values[:-1], df["LON"].values[:-1], df["LAT"].values[1:], df["LON"].values[1:])
    assert np.median(np.hypot(np.diff(x), np.diff(y)) / true) > 1.5


def test_local_plane_round_trip_across_the_antimeridian():
    x, y = to_local(52.1, -179.9, 52.0, 179.9)
    assert 0 < x < 15_000
    lat, lon = from_local(x, y, 52.0, 179.9)
    assert haversine(lat, lon, 52.1, -179.9) < 0.01


def test_split_is_by_vessel_and_reproducible():
    mmsi = np.repeat(np.arange(1000), 3)
    split = split_vessels(mmsi)
    train, val, test = (set(split[k].tolist()) for k in ("train", "val", "test"))
    assert not (train & val or train & test or val & test)
    assert train | val | test == set(range(1000))
    assert (len(train), len(val), len(test)) == (700, 150, 150)
    assert np.array_equal(split_vessels(mmsi)["test"], split["test"])


def test_constant_velocity_is_exact_on_a_straight_track():
    w = build_windows(clean_positions(straight_track()))
    for pred in (predict_constant_velocity(w["track"], 60), predict_last_report(w, 60)):
        assert errors_from_local(pred, w)[w["valid"]].max() < 60
    still = displacement_metrics(errors_from_local(predict_still(w["track"], 60), w), w["valid"], (10, 60))
    assert still["60"]["FDE_m"] == pytest.approx(12 * KNOT_MS * 3600, rel=0.01)
    assert still["10"]["FDE_m"] == pytest.approx(12 * KNOT_MS * 600, rel=0.01)


def test_input_never_depends_on_messages_after_the_anchor():
    df = clean_positions(straight_track())
    w = build_windows(df)
    k = len(w["t0"]) // 2
    seconds = df["BaseDateTime"].astype("datetime64[ns]").astype("int64") / 1e9
    moved = df.copy()
    moved.loc[(seconds > w["t0"][k]).to_numpy(), "LAT"] += 0.02
    w2 = build_windows(moved)
    np.testing.assert_array_equal(w["track"][k], w2["track"][k])
    np.testing.assert_array_equal(w["sog"][k], w2["sog"][k])


def test_target_minutes_straddling_the_anchor_are_masked():
    # Un message toutes les 70 s : la minute 1 est toujours encadrée par l'ancre.
    w = build_windows(clean_positions(straight_track(every=70)))
    assert not w["valid"][:, 0].any()
    assert w["valid"][:, 1:].all()
    # Un message toutes les 60 s : la minute 1 tombe sur un vrai message.
    assert build_windows(clean_positions(straight_track(every=60)))["valid"].all()


def test_long_gaps_split_segments_and_short_ones_mask_targets():
    df = straight_track(minutes=240)
    seconds = (df["BaseDateTime"] - df["BaseDateTime"].iloc[0]).dt.total_seconds()
    assert clean_positions(df[~seconds.between(7000, 7700)])["segment"].nunique() == 2
    w = build_windows(clean_positions(df[~seconds.between(7000, 7300)]))
    assert not w["valid"][:, 1:].all()


def test_isolated_position_spike_is_removed():
    df = straight_track()
    df.loc[50, "LAT"] += 1.0
    cleaned = clean_positions(df)
    assert len(cleaned) == len(df) - 1
    assert cleaned["segment"].nunique() == 1


def test_slow_vessels_yield_no_window():
    with pytest.raises(ValueError):
        build_windows(clean_positions(straight_track(knots=0.5)))


def test_model_frame_is_aligned_with_recent_velocity_and_invertible():
    w = build_windows(clean_positions(straight_track(course=200.0)))
    features, angle, constant = model_inputs(w)
    assert features.shape[1:] == (20, 7)
    assert np.abs(features[:, :, 1]).max() < 5        # aucune dérive latérale
    assert features[:, :, 5] == pytest.approx(1, abs=0.01)  # cap dans l'axe
    np.testing.assert_allclose(rotate(rotate(constant, angle), angle, inverse=True), constant, atol=0.05)


def test_metrics_ignore_masked_minutes():
    errors = np.array([[999.0, 10.0, 20.0], [1.0, 2.0, 999.0]])
    valid = np.array([[False, True, True], [True, True, False]])
    m = displacement_metrics(errors, valid, (2, 3))
    assert m["2"] == {"ADE_m": 5.8, "FDE_m": 6.0, "windows": 2}  # (10 + 1,5) / 2 = 5,75
    assert m["3"] == {"ADE_m": 15.0, "FDE_m": 20.0, "windows": 1}


def test_load_positions_accepts_noaa_and_database_headers(tmp_path):
    df = straight_track(minutes=10)
    df.to_csv(tmp_path / "noaa.csv", index=False)
    df.rename(columns={"MMSI": "mmsi", "BaseDateTime": "base_date_time", "LAT": "lat", "LON": "lon",
                       "SOG": "sog", "COG": "cog", "VesselType": "vessel_type_id"}
              ).to_csv(tmp_path / "db.csv", index=False)
    loaded = load_positions([tmp_path / "noaa.csv", tmp_path / "db.csv"])
    assert len(loaded) == 2 * len(df)
    assert pd.api.types.is_datetime64_any_dtype(loaded["BaseDateTime"])
