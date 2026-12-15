from __future__ import annotations

import numpy as np
import pandas as pd

CLASSES = (
    "normal_movement",
    "sudden_braking",
    "rough_road_impact",
    "possible_collision",
)

REQUIRED_COLUMNS = (
    "recording_id",
    "participant_id",
    "t_ms",
    "accel_x",
    "accel_y",
    "accel_z",
    "gyro_x",
    "gyro_y",
    "gyro_z",
    "speed_mps",
    "label",
)

FEATURE_NAMES = [
    "peak_linear_accel_mss",
    "mean_accel_mag_mss",
    "std_accel_mag_mss",
    "p95_linear_accel_mss",
    "max_jerk_mss_s",
    "rms_linear_accel_mss",
    "max_gyro_rps",
    "mean_gyro_rps",
    "std_gyro_rps",
    "mean_speed_mps",
    "min_speed_mps",
    "speed_drop_mps",
    "high_impact_samples",
    "moderate_impact_samples",
    "accel_x_abs_max",
    "accel_y_abs_max",
    "accel_z_dyn_abs_max",
    "dt_mean_ms",
]


def validate_sensor_dataframe(df: pd.DataFrame, source: str = "<dataframe>") -> None:
    if df.empty:
        raise ValueError(f"{source}: dataset is empty")
    missing = set(REQUIRED_COLUMNS).difference(df.columns)
    if missing:
        raise ValueError(f"{source}: missing required columns: {sorted(missing)}")

    numeric_cols = ["t_ms", "accel_x", "accel_y", "accel_z", "gyro_x", "gyro_y", "gyro_z", "speed_mps"]
    arr = df[numeric_cols].to_numpy(dtype=float)
    if not np.isfinite(arr).all():
        raise ValueError(f"{source}: numeric sensor columns contain NaN or Inf")

    bad_labels = set(df["label"].unique()).difference(CLASSES)
    if bad_labels:
        raise ValueError(f"{source}: unsupported class labels: {sorted(bad_labels)}")


def segment_by_time_gaps(df: pd.DataFrame, max_gap_ms: float = 300.0) -> pd.DataFrame:
    """Split each recording into contiguous segments whenever timestamp gap exceeds max_gap_ms."""
    out = df.sort_values(["recording_id", "t_ms"]).reset_index(drop=True).copy()
    seg_keys: list[str] = []
    seg_idx = 0
    prev_rec = None
    prev_t = None

    for row in out.itertuples(index=False):
        if row.recording_id != prev_rec or (prev_t is not None and (row.t_ms - prev_t) > max_gap_ms):
            seg_idx += 1
        seg_keys.append(f"{row.recording_id}__seg{seg_idx}")
        prev_rec = row.recording_id
        prev_t = row.t_ms

    out["segment_key"] = seg_keys
    return out


def extract_window_features(window_df: pd.DataFrame) -> dict[str, float]:
    ax = window_df["accel_x"].to_numpy(dtype=np.float64)
    ay = window_df["accel_y"].to_numpy(dtype=np.float64)
    az = window_df["accel_z"].to_numpy(dtype=np.float64)
    gx = window_df["gyro_x"].to_numpy(dtype=np.float64)
    gy = window_df["gyro_y"].to_numpy(dtype=np.float64)
    gz = window_df["gyro_z"].to_numpy(dtype=np.float64)
    speed = window_df["speed_mps"].to_numpy(dtype=np.float64)
    t_ms = window_df["t_ms"].to_numpy(dtype=np.float64)

    # Clip physical sensor outliers safely
    ax = np.clip(ax, -200.0, 200.0)
    ay = np.clip(ay, -200.0, 200.0)
    az = np.clip(az, -200.0, 200.0)
    gx = np.clip(gx, -50.0, 50.0)
    gy = np.clip(gy, -50.0, 50.0)
    gz = np.clip(gz, -50.0, 50.0)

    accel_mag = np.sqrt(ax**2 + ay**2 + az**2)
    az_dyn = az - 9.80665
    lin_mag = np.sqrt(ax**2 + ay**2 + az_dyn**2)
    gyro_mag = np.sqrt(gx**2 + gy**2 + gz**2)

    dt_ms = np.diff(t_ms)
    dt_ms_clean = np.where(dt_ms > 1.0, dt_ms, 50.0)
    dt_mean_ms = float(np.mean(dt_ms_clean)) if len(dt_ms_clean) > 0 else 50.0

    if len(lin_mag) > 1:
        jerk = np.abs(np.diff(lin_mag)) / (dt_ms_clean / 1000.0)
        max_jerk = float(np.max(jerk))
    else:
        max_jerk = 0.0

    return {
        "peak_linear_accel_mss": float(np.max(lin_mag)),
        "mean_accel_mag_mss": float(np.mean(accel_mag)),
        "std_accel_mag_mss": float(np.std(accel_mag)),
        "p95_linear_accel_mss": float(np.percentile(lin_mag, 95)),
        "max_jerk_mss_s": max_jerk,
        "rms_linear_accel_mss": float(np.sqrt(np.mean(lin_mag**2))),
        "max_gyro_rps": float(np.max(gyro_mag)),
        "mean_gyro_rps": float(np.mean(gyro_mag)),
        "std_gyro_rps": float(np.std(gyro_mag)),
        "mean_speed_mps": float(np.mean(speed)),
        "min_speed_mps": float(np.min(speed)),
        "speed_drop_mps": float(max(speed[0] - speed[-1], 0.0)),
        "high_impact_samples": float(np.sum(lin_mag >= 20.0)),
        "moderate_impact_samples": float(np.sum((lin_mag >= 8.0) & (lin_mag < 20.0))),
        "accel_x_abs_max": float(np.max(np.abs(ax))),
        "accel_y_abs_max": float(np.max(np.abs(ay))),
        "accel_z_dyn_abs_max": float(np.max(np.abs(az_dyn))),
        "dt_mean_ms": dt_mean_ms,
    }


def build_feature_windows(
    df: pd.DataFrame,
    *,
    window_size: int = 60,
    step_size: int = 30,
) -> tuple[pd.DataFrame, np.ndarray, np.ndarray]:
    """Create sliding-window feature vectors with group IDs for leakage-safe splitting."""
    validate_sensor_dataframe(df)
    segmented = segment_by_time_gaps(df)

    rows: list[dict[str, float]] = []
    labels: list[str] = []
    groups: list[str] = []

    for _, seg_df in segmented.groupby("segment_key", sort=False):
        seg_df = seg_df.reset_index(drop=True)
        if len(seg_df) < window_size:
            continue
        rec_id = str(seg_df["recording_id"].iloc[0])
        for start in range(0, len(seg_df) - window_size + 1, step_size):
            win = seg_df.iloc[start : start + window_size]
            # Assign non-normal class priority if event occurs inside window
            win_labels = set(win["label"].tolist())
            if "possible_collision" in win_labels:
                y = "possible_collision"
            elif "rough_road_impact" in win_labels:
                y = "rough_road_impact"
            elif "sudden_braking" in win_labels:
                y = "sudden_braking"
            else:
                y = "normal_movement"
            rows.append(extract_window_features(win))
            labels.append(y)
            groups.append(rec_id)

    X_df = pd.DataFrame(rows, columns=FEATURE_NAMES)
    return X_df, np.asarray(labels), np.asarray(groups)
