from __future__ import annotations

import numpy as np
import pandas as pd
from fastapi import FastAPI
from pydantic import BaseModel, Field

from rescuenet_ai.preprocessing import FEATURE_NAMES, extract_window_features


class SamplePoint(BaseModel):
    t_ms: float = Field(ge=0)
    accel_x: float
    accel_y: float
    accel_z: float
    gyro_x: float | None = 0.0
    gyro_y: float | None = 0.0
    gyro_z: float | None = 0.0
    speed_mps: float | None = 0.0


def score_samples_with_model(model, samples: list[dict]) -> dict:
    df = pd.DataFrame(
        [
            {
                "t_ms": float(s["t_ms"]),
                "accel_x": float(s["accel_x"]),
                "accel_y": float(s["accel_y"]),
                "accel_z": float(s["accel_z"]),
                "gyro_x": float(s.get("gyro_x") or 0.0),
                "gyro_y": float(s.get("gyro_y") or 0.0),
                "gyro_z": float(s.get("gyro_z") or 0.0),
                "speed_mps": float(s.get("speed_mps") or 0.0),
            }
            for s in samples
        ]
    )
    feats = extract_window_features(df)
    vec = np.array([[feats[name] for name in FEATURE_NAMES]], dtype=np.float64)
    probs_arr = model.predict_proba(vec)[0]
    probs = {cls: round(float(p), 4) for cls, p in zip(model.classes_, probs_arr, strict=True)}
    pred_cls = max(probs, key=lambda k: probs[k])
    return {
        "predicted_class": pred_cls,
        "confidence_score": probs[pred_cls],
        "class_probabilities": probs,
        "features": feats,
    }


def create_standalone_ai_app(model) -> FastAPI:
    app = FastAPI(title="RescueNet AI Inference Microservice", version="1.0.0")

    @app.get("/health")
    def health():
        return {"status": "ok", "classes": list(model.classes_)}

    @app.post("/infer")
    def infer(samples: list[SamplePoint]):
        return score_samples_with_model(model, [s.model_dump() for s in samples])

    return app
