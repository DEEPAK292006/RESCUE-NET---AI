from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import GroupShuffleSplit
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder, StandardScaler
from xgboost import XGBClassifier

from rescuenet_ai.dataset import generate_controlled_synthetic_dataset
from rescuenet_ai.preprocessing import CLASSES, FEATURE_NAMES, build_feature_windows


class EncodedModelWrapper:
    """Wraps a scikit-learn/XGBoost estimator with LabelEncoder so classes_ are string labels."""

    def __init__(self, pipeline: Pipeline, encoder: LabelEncoder) -> None:
        self.pipeline = pipeline
        self.encoder = encoder
        self.classes_ = list(encoder.classes_)

    def predict(self, X: np.ndarray) -> np.ndarray:
        idx = self.pipeline.predict(X)
        return self.encoder.inverse_transform(idx)

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        return self.pipeline.predict_proba(X)


def evaluate_predictions(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, Any]:
    labels = list(CLASSES)
    cm = confusion_matrix(y_true, y_pred, labels=labels)
    report = classification_report(y_true, y_pred, labels=labels, output_dict=True, zero_division=0)

    # Collision-specific false positive & false negative rates
    pos_label = "possible_collision"
    is_pos_true = y_true == pos_label
    is_pos_pred = y_pred == pos_label
    tp = int(np.sum(is_pos_true & is_pos_pred))
    fp = int(np.sum((~is_pos_true) & is_pos_pred))
    fn = int(np.sum(is_pos_true & (~is_pos_pred)))
    tn = int(np.sum((~is_pos_true) & (~is_pos_pred)))

    fpr = round(fp / max(1, fp + tn), 4)
    fnr = round(fn / max(1, fn + tp), 4)

    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision_macro": round(float(precision_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "recall_macro": round(float(recall_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "f1_macro": round(float(f1_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "collision_false_positive_rate": fpr,
        "collision_false_negative_rate": fnr,
        "confusion_matrix_labels": labels,
        "confusion_matrix": cm.tolist(),
        "per_class": {
            cls: {
                "precision": round(float(report[cls]["precision"]), 4),
                "recall": round(float(report[cls]["recall"]), 4),
                "f1": round(float(report[cls]["f1-score"]), 4),
                "support": int(report[cls]["support"]),
            }
            for cls in labels
        },
    }


def train_and_evaluate(artifacts_dir: str | Path, seed: int = 2027) -> dict[str, Any]:
    out_dir = Path(artifacts_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    df = generate_controlled_synthetic_dataset(recordings_per_class=60, samples_per_recording=120, seed=seed)
    X_df, y, groups = build_feature_windows(df, window_size=60, step_size=30)

    splitter = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=seed)
    train_idx, test_idx = next(splitter.split(X_df, y, groups))

    train_groups = set(groups[train_idx].tolist())
    test_groups = set(groups[test_idx].tolist())
    assert train_groups.isdisjoint(test_groups), "Group leakage detected across train/test split!"

    X_train = X_df.iloc[train_idx].to_numpy(dtype=np.float64)
    X_test = X_df.iloc[test_idx].to_numpy(dtype=np.float64)
    y_train = y[train_idx]
    y_test = y[test_idx]

    encoder = LabelEncoder()
    encoder.fit(list(CLASSES))
    y_train_enc = encoder.transform(y_train)

    candidates = {
        "random_forest_baseline": Pipeline(
            [
                ("scaler", StandardScaler()),
                ("clf", RandomForestClassifier(n_estimators=200, max_depth=12, random_state=seed)),
            ]
        ),
        "xgboost_classifier": Pipeline(
            [
                ("scaler", StandardScaler()),
                (
                    "clf",
                    XGBClassifier(
                        n_estimators=180,
                        max_depth=5,
                        learning_rate=0.08,
                        subsample=0.9,
                        colsample_bytree=0.9,
                        eval_metric="mlogloss",
                        random_state=seed,
                    ),
                ),
            ]
        ),
        "mlp_neural_baseline": Pipeline(
            [
                ("scaler", StandardScaler()),
                ("clf", MLPClassifier(hidden_layer_sizes=(64, 32), max_iter=400, random_state=seed)),
            ]
        ),
    }

    eval_models: dict[str, Any] = {}
    trained_wrappers: dict[str, EncodedModelWrapper] = {}

    for name, pipe in candidates.items():
        pipe.fit(X_train, y_train_enc)
        wrapper = EncodedModelWrapper(pipe, encoder)
        y_pred = wrapper.predict(X_test)
        eval_models[name] = evaluate_predictions(y_test, y_pred)
        trained_wrappers[name] = wrapper

    # Select model with highest macro F1 and lowest collision false-negative rate
    best_name = max(
        eval_models.keys(),
        key=lambda k: (eval_models[k]["f1_macro"], -eval_models[k]["collision_false_negative_rate"]),
    )
    best_model = trained_wrappers[best_name]

    joblib.dump(best_model, out_dir / "best_model.joblib")

    preprocessing_config = {
        "window_size": 60,
        "step_size": 30,
        "sampling_hz": 20.0,
        "max_gap_ms": 300.0,
        "feature_names": FEATURE_NAMES,
        "classes": list(CLASSES),
        "impact_gate_min_linear_accel_mss": 24.0,
        "confirmation_min_confidence": 0.70,
        "stationary_lin_accel_mss": 1.2,
        "stationary_gyro_rps": 0.25,
    }
    (out_dir / "preprocessing_config.json").write_text(json.dumps(preprocessing_config, indent=2), encoding="utf-8")

    class_dist = {cls: int(np.sum(y == cls)) for cls in CLASSES}
    metadata = {
        "model_version": "1.0.0",
        "best_model_name": best_name,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "seed": seed,
        "feature_names": FEATURE_NAMES,
        "classes": list(CLASSES),
        "total_windows": int(len(y)),
        "train_windows": int(len(train_idx)),
        "test_windows": int(len(test_idx)),
        "train_groups_count": len(train_groups),
        "test_groups_count": len(test_groups),
        "class_distribution": class_dist,
        "dataset_provenance": (
            "Synthetic controlled physics-grounded dataset (240 recordings across 4 classes, "
            "group-split by recording_id). Real-world crash recall is NOT established by synthetic metrics."
        ),
    }
    (out_dir / "training_metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    report = {
        "metadata": metadata,
        "models": eval_models,
        "caveat": (
            "Evaluation reflects held-out synthetic recordings only. Independent real-world validation "
            "with naturalistic driving & pothole sessions is required before field deployment."
        ),
    }
    (out_dir / "evaluation_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    default_dir = Path(__file__).resolve().parents[2] / "artifacts"
    res = train_and_evaluate(default_dir)
    print(json.dumps(res["models"], indent=2))
