"""Export trained scikit-learn Random Forest pipeline to portable JSON for Netlify Functions."""

from __future__ import annotations

import json
from pathlib import Path

import joblib

import rescuenet_ai.model_wrapper  # noqa: F401
from rescuenet_ai.preprocessing import FEATURE_NAMES


def export_rf_to_json(joblib_path: Path, metadata_path: Path, out_path: Path) -> None:
    wrapper = joblib.load(joblib_path)
    meta = json.loads(metadata_path.read_text(encoding="utf-8"))

    scaler = wrapper.pipeline.named_steps["scaler"]
    clf = wrapper.pipeline.named_steps["clf"]

    if not hasattr(clf, "estimators_"):
        raise ValueError("Selected model is not a tree ensemble with estimators_")

    trees = []
    for est in clf.estimators_:
        t = est.tree_
        trees.append(
            {
                "children_left": t.children_left.tolist(),
                "children_right": t.children_right.tolist(),
                "feature": t.feature.tolist(),
                "threshold": [round(float(x), 6) for x in t.threshold.tolist()],
                "value": [
                    [round(float(v), 6) for v in node[0]]
                    for node in t.value.tolist()
                ],
            }
        )

    payload = {
        "model_name": meta.get("best_model_name", "random_forest_baseline"),
        "model_version": meta.get("model_version", "1.0.0"),
        "dataset_provenance": meta.get("dataset_provenance", ""),
        "classes": list(wrapper.classes_),
        "feature_names": list(FEATURE_NAMES),
        "scaler_mean": [round(float(x), 8) for x in scaler.mean_.tolist()],
        "scaler_scale": [round(float(x), 8) for x in scaler.scale_.tolist()],
        "trees": trees,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload), encoding="utf-8")
    print(f"Exported {len(trees)} trees ({out_path.stat().st_size} bytes) to {out_path}")


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[4]
    artifacts = root / "services" / "ai-engine" / "artifacts"
    export_rf_to_json(
        artifacts / "best_model.joblib",
        artifacts / "training_metadata.json",
        root / "netlify" / "functions" / "rf_model.json",
    )
