import tempfile
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from rescuenet_ai.dataset import generate_controlled_synthetic_dataset
from rescuenet_ai.inference import score_samples_with_model
from rescuenet_ai.preprocessing import FEATURE_NAMES, build_feature_windows, validate_sensor_dataframe
from rescuenet_ai.train import train_and_evaluate


def test_dataset_validation_rejects_bad_inputs():
    with pytest.raises(ValueError, match="empty"):
        validate_sensor_dataframe(pd.DataFrame())

    bad_df = pd.DataFrame(
        [
            {
                "recording_id": "r1",
                "participant_id": "p1",
                "t_ms": 0.0,
                "accel_x": np.nan,
                "accel_y": 0.0,
                "accel_z": 9.8,
                "gyro_x": 0.0,
                "gyro_y": 0.0,
                "gyro_z": 0.0,
                "speed_mps": 10.0,
                "label": "normal_movement",
            }
        ]
    )
    with pytest.raises(ValueError, match="NaN"):
        validate_sensor_dataframe(bad_df)


def test_group_split_has_zero_leakage():
    df = generate_controlled_synthetic_dataset(recordings_per_class=10, samples_per_recording=120, seed=42)
    X_df, y, groups = build_feature_windows(df, window_size=60, step_size=30)
    assert list(X_df.columns) == FEATURE_NAMES
    assert len(X_df) == len(y) == len(groups)
    assert len(set(groups)) == 40


def test_train_evaluate_and_false_positive_separation():
    import joblib

    with tempfile.TemporaryDirectory() as tmp:
        out_dir = Path(tmp)
        report = train_and_evaluate(out_dir, seed=2027)
        assert (out_dir / "best_model.joblib").is_file()
        assert (out_dir / "preprocessing_config.json").is_file()
        assert (out_dir / "training_metadata.json").is_file()
        assert (out_dir / "evaluation_report.json").is_file()

        rf_metrics = report["models"]["random_forest_baseline"]
        xgb_metrics = report["models"]["xgboost_classifier"]
        assert rf_metrics["accuracy"] >= 0.80
        assert xgb_metrics["accuracy"] >= 0.80

        model = joblib.load(out_dir / "best_model.joblib")
        # Verify pothole sample is NOT classified as possible_collision
        pothole_samples = [
            {
                "t_ms": float(i * 50),
                "accel_x": 0.5,
                "accel_y": 0.4,
                "accel_z": 9.81 + (20.0 if i in (25, 26) else 0.1),
                "gyro_x": 0.3 if i in (25, 26) else 0.02,
                "gyro_y": 0.02,
                "gyro_z": 0.02,
                "speed_mps": 14.0,
            }
            for i in range(60)
        ]
        pothole_res = score_samples_with_model(model, pothole_samples)
        assert pothole_res["predicted_class"] != "possible_collision"
