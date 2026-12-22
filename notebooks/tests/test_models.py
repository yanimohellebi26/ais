"""Tests des scripts qui utilisent PyTorch (ignorés s'il est absent, comme dans la CI)."""
import sys
from pathlib import Path

import numpy as np
import pytest

torch = pytest.importorskip("torch")
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

import pandas as pd  # noqa: E402

from ais_tracks import build_windows, clean_positions, predict_constant_velocity  # noqa: E402
from export_predictions import coordinates, error_table, pick_windows  # noqa: E402
from test_ais_tracks import straight_track  # noqa: E402
from train_eco_v2 import TrajectoryModel, fit_stats, make_splits, predict  # noqa: E402


def fleet(n=20):
    return clean_positions(pd.concat([
        straight_track(mmsi=366000000 + i, course=17.0 * i, knots=8 + i % 5, start=day)
        for i in range(n) for day in ("2024-01-01", "2024-01-02")], ignore_index=True))


def test_untrained_model_equals_constant_velocity():
    w = build_windows(fleet())
    model = TrajectoryModel(hidden=16, layers=1, heads=2)
    np.testing.assert_allclose(predict(model, w, fit_stats(w), "cpu"),
                               predict_constant_velocity(w["track"], 60), atol=0.05)


def test_splits_share_no_vessel_and_keep_the_last_day_for_test():
    windows, _, last_day = make_splits(fleet(), seed=42)
    train, val, test = (set(windows[k]["mmsi"].tolist()) for k in ("train", "val", "test"))
    assert train and val and test
    assert not (train & val or train & test or val & test)
    limit = last_day.timestamp()
    assert max(windows["train"]["t0"].max(), windows["val"]["t0"].max()) + 3600 < limit
    assert windows["test"]["t0"].min() >= limit


def test_exported_errors_can_be_recomputed_from_rounded_coordinates():
    w = pick_windows(build_windows(fleet()), 5, seed=1)
    assert len(np.unique(w["mmsi"])) == 5
    actual = coordinates(w["target"][0], w["lat0"][0], w["lon0"][0])
    pred = coordinates(predict_constant_velocity(w["track"], 60)[0], w["lat0"][0], w["lon0"][0])
    errors = error_table(pred, actual, w["valid"][0])
    assert set(errors) == {"10", "30", "60"}
    assert errors["60"]["FDE_m"] < 60


def test_v1_code_is_extracted_without_running_the_training():
    pytest.importorskip("pyproj")
    pytest.importorskip("sklearn")
    from evaluate_baselines import load_v1_code
    v1 = load_v1_code()
    model = v1["ImprovedLSTMTransformer"]()
    assert sum(p.numel() for p in model.parameters()) == 15_901_446  # valeur de train.log
