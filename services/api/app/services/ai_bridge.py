import json
import math
from pathlib import Path
from typing import Any

# Locate AI engine artifact directory when available
_ARTIFACTS_DIR = Path(__file__).resolve().parents[3] / "ai-engine" / "artifacts"
_MODEL_META_PATH = _ARTIFACTS_DIR / "training_metadata.json"
_MODEL_JOBLIB_PATH = _ARTIFACTS_DIR / "best_model.joblib"
_EVAL_REPORT_PATH = _ARTIFACTS_DIR / "evaluation_report.json"

_LOADED_PIPELINE: Any = None
_LOADED_META: dict[str, Any] | None = None

LIMITATIONS_NOTICE = (
    "Probability estimate from experimental crash-detection model; not proof of a collision "
    "and not a certified safety system. Trained/evaluated on synthetic & controlled datasets."
)


def _try_load_trained_model() -> tuple[Any, dict[str, Any] | None]:
    global _LOADED_PIPELINE, _LOADED_META
    if _LOADED_PIPELINE is not None and _LOADED_META is not None:
        return _LOADED_PIPELINE, _LOADED_META
    if _MODEL_JOBLIB_PATH.is_file() and _MODEL_META_PATH.is_file():
        try:
            import joblib  # type: ignore

            _LOADED_PIPELINE = joblib.load(_MODEL_JOBLIB_PATH)
            _LOADED_META = json.loads(_MODEL_META_PATH.read_text(encoding="utf-8"))
            return _LOADED_PIPELINE, _LOADED_META
        except Exception:
            return None, None
    return None, None


def extract_window_summary_features(samples: list[dict[str, Any]], sampling_hz: float = 20.0) -> dict[str, float]:
    """Compute physical and statistical window features matching ai-engine preprocessing."""
    import numpy as np

    ax = np.clip(np.array([float(s["accel_x"]) for s in samples], dtype=np.float64), -200.0, 200.0)
    ay = np.clip(np.array([float(s["accel_y"]) for s in samples], dtype=np.float64), -200.0, 200.0)
    az = np.clip(np.array([float(s["accel_z"]) for s in samples], dtype=np.float64), -200.0, 200.0)
    az_dyn = az - 9.80665

    # Linear acceleration magnitude removing nominal 1g on vertical axis
    accel_mag = np.sqrt(ax**2 + ay**2 + az**2)
    lin_accel_mag = np.sqrt(ax**2 + ay**2 + az_dyn**2)
    peak_linear_accel = float(np.max(lin_accel_mag))
    mean_accel_mag = float(np.mean(accel_mag))
    std_accel_mag = float(np.std(accel_mag))
    p95_linear_accel = float(np.percentile(lin_accel_mag, 95))
    rms_linear_accel = float(np.sqrt(np.mean(lin_accel_mag**2)))

    t_ms = np.array([float(s.get("t_ms") or (idx * 1000.0 / max(sampling_hz, 1.0))) for idx, s in enumerate(samples)], dtype=np.float64)
    if len(t_ms) > 1:
        dt_ms_arr = np.diff(t_ms)
        dt_clean_ms = np.where(dt_ms_arr > 1.0, dt_ms_arr, 1000.0 / max(sampling_hz, 1.0))
        dt_mean_ms = float(np.mean(dt_clean_ms))
        dt_sec = dt_clean_ms / 1000.0
    else:
        dt_mean_ms = 1000.0 / max(sampling_hz, 1.0)
        dt_sec = np.array([dt_mean_ms / 1000.0], dtype=np.float64)

    jerk = np.abs(np.diff(lin_accel_mag)) / dt_sec if len(lin_accel_mag) > 1 else np.array([0.0])
    max_jerk = float(np.max(jerk))

    gx = np.clip(np.array([float(s.get("gyro_x") or 0.0) for s in samples], dtype=np.float64), -50.0, 50.0)
    gy = np.clip(np.array([float(s.get("gyro_y") or 0.0) for s in samples], dtype=np.float64), -50.0, 50.0)
    gz = np.clip(np.array([float(s.get("gyro_z") or 0.0) for s in samples], dtype=np.float64), -50.0, 50.0)
    gyro_mag = np.sqrt(gx**2 + gy**2 + gz**2)
    max_gyro = float(np.max(gyro_mag))
    mean_gyro = float(np.mean(gyro_mag))
    std_gyro = float(np.std(gyro_mag))

    speeds = [float(s["speed_mps"]) for s in samples if s.get("speed_mps") is not None]
    mean_speed = float(np.mean(speeds)) if speeds else 0.0
    min_speed = float(np.min(speeds)) if speeds else 0.0
    speed_drop = float(max(speeds[0] - speeds[-1], 0.0)) if len(speeds) >= 2 else 0.0

    high_impact_count = float(np.sum(lin_accel_mag >= 20.0))
    moderate_impact_count = float(np.sum((lin_accel_mag >= 8.0) & (lin_accel_mag < 20.0)))

    return {
        "peak_linear_accel_mss": peak_linear_accel,
        "mean_accel_mag_mss": mean_accel_mag,
        "std_accel_mag_mss": std_accel_mag,
        "p95_linear_accel_mss": p95_linear_accel,
        "max_jerk_mss_s": max_jerk,
        "rms_linear_accel_mss": rms_linear_accel,
        "max_gyro_rps": max_gyro,
        "mean_gyro_rps": mean_gyro,
        "std_gyro_rps": std_gyro,
        "mean_speed_mps": mean_speed,
        "min_speed_mps": min_speed,
        "speed_drop_mps": speed_drop,
        "high_impact_samples": high_impact_count,
        "moderate_impact_samples": moderate_impact_count,
        "accel_x_abs_max": float(np.max(np.abs(ax))),
        "accel_y_abs_max": float(np.max(np.abs(ay))),
        "accel_z_dyn_abs_max": float(np.max(np.abs(az_dyn))),
        "dt_mean_ms": dt_mean_ms,
    }


def evaluate_sensor_window(samples: list[dict[str, Any]], sampling_hz: float = 20.0) -> dict[str, Any]:
    feats = extract_window_summary_features(samples, sampling_hz=sampling_hz)
    peak_lin = feats["peak_linear_accel_mss"]
    max_gyro = feats["max_gyro_rps"]
    mean_speed = feats["mean_speed_mps"]

    stationary = peak_lin < 1.2 and max_gyro < 0.25 and mean_speed < 0.8
    if stationary:
        probs = {
            "normal_movement": 0.99,
            "sudden_braking": 0.005,
            "rough_road_impact": 0.004,
            "possible_collision": 0.001,
        }
        return {
            "predicted_class": "normal_movement",
            "confidence_score": 0.99,
            "class_probabilities": probs,
            "peak_linear_accel_mss": round(peak_lin, 3),
            "max_gyro_rps": round(max_gyro, 3),
            "impact_gate_passed": False,
            "stationary_suppressed": True,
            "requires_confirmation": False,
            "model_name": "rescuenet_stationary_gate",
            "model_version": "1.0.0",
            "explanation_summary": (
                f"Device appears stationary (peak linear accel {peak_lin:.2f} m/s^2, "
                f"max gyro {max_gyro:.2f} rad/s). Crash triggers suppressed."
            ),
            "limitations_notice": LIMITATIONS_NOTICE,
        }

    pipeline, meta = _try_load_trained_model()
    if pipeline is not None and meta is not None:
        import numpy as np

        feature_names: list[str] = meta["feature_names"]
        vec = np.array([[feats[name] for name in feature_names]], dtype=np.float64)
        raw_probs = pipeline.predict_proba(vec)[0]
        classes: list[str] = list(pipeline.classes_)
        probs = {cls: round(float(p), 4) for cls, p in zip(classes, raw_probs, strict=True)}
        pred_cls = max(probs, key=lambda k: probs[k])
        conf = probs[pred_cls]
        model_name = meta.get("best_model_name", "trained_pipeline")
        model_version = meta.get("model_version", "1.0.0")
    else:
        # Fallback deterministic physics heuristic ONLY when artifact has not been trained yet.
        # Uses explicit logistic scoring over peak linear accel, jerk, and gyro magnitude.
        collision_score = 1.0 / (1.0 + math.exp(-(0.18 * (peak_lin - 24.0) + 0.4 * (max_gyro - 2.0))))
        rough_score = max(0.05, min(0.7, (1.0 - collision_score) * (peak_lin / 30.0)))
        brake_score = max(0.05, min(0.5, feats["speed_drop_mps"] / 15.0 * (1.0 - collision_score)))
        normal_score = max(0.01, 1.0 - collision_score - rough_score * 0.5 - brake_score * 0.5)
        total = normal_score + brake_score + rough_score + collision_score
        probs = {
            "normal_movement": round(normal_score / total, 4),
            "sudden_braking": round(brake_score / total, 4),
            "rough_road_impact": round(rough_score / total, 4),
            "possible_collision": round(collision_score / total, 4),
        }
        pred_cls = max(probs, key=lambda k: probs[k])
        conf = probs[pred_cls]
        model_name = "untrained_physics_fallback"
        model_version = "0.1.0"

    impact_gate_passed = peak_lin >= 24.0 and probs.get("possible_collision", 0.0) >= 0.70
    requires_confirmation = pred_cls == "possible_collision" and impact_gate_passed

    summary = (
        f"Window classified as '{pred_cls}' (p={conf:.2f}). "
        f"Peak linear accel: {peak_lin:.2f} m/s^2 (gate >= 24.0 m/s^2: {'PASS' if peak_lin >= 24.0 else 'NO'}), "
        f"max angular rate: {max_gyro:.2f} rad/s, max jerk: {feats['max_jerk_mss_s']:.1f} m/s^3."
    )

    return {
        "predicted_class": pred_cls,
        "confidence_score": round(float(conf), 4),
        "class_probabilities": probs,
        "peak_linear_accel_mss": round(peak_lin, 3),
        "max_gyro_rps": round(max_gyro, 3),
        "impact_gate_passed": impact_gate_passed,
        "stationary_suppressed": False,
        "requires_confirmation": requires_confirmation,
        "model_name": model_name,
        "model_version": model_version,
        "explanation_summary": summary,
        "limitations_notice": LIMITATIONS_NOTICE,
    }


def get_model_health_info() -> dict[str, Any]:
    _, meta = _try_load_trained_model()
    eval_report = None
    if _EVAL_REPORT_PATH.is_file():
        try:
            eval_report = json.loads(_EVAL_REPORT_PATH.read_text(encoding="utf-8"))
        except Exception:
            eval_report = None

    return {
        "artifact_loaded": meta is not None,
        "model_name": meta.get("best_model_name") if meta else "untrained_physics_fallback",
        "model_version": meta.get("model_version") if meta else "0.1.0",
        "dataset_provenance": meta.get("dataset_provenance") if meta else "No trained artifact loaded yet",
        "evaluation_summary": eval_report.get("models") if isinstance(eval_report, dict) else None,
        "limitations_notice": LIMITATIONS_NOTICE,
    }
