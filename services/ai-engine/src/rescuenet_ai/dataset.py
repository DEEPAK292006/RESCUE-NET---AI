from __future__ import annotations

import numpy as np
import pandas as pd


def generate_controlled_synthetic_dataset(
    *,
    recordings_per_class: int = 60,
    samples_per_recording: int = 120,
    sampling_hz: float = 20.0,
    seed: int = 2027,
) -> pd.DataFrame:
    """Generate a reproducible, explicitly synthetic controlled sensor dataset.

    Classes:
      - normal_movement: steady cruising, turns, minor road vibration
      - sudden_braking: sustained longitudinal deceleration + speed drop, low vertical spike
      - rough_road_impact: brief high vertical impulse (pothole/speed bump), minimal speed loss
      - possible_collision: severe multi-axis impact (>=24 m/s^2), high rotational rate, abrupt speed drop
    """
    rng = np.random.default_rng(seed)
    dt_ms = 1000.0 / sampling_hz
    all_rows: list[dict] = []

    classes = ("normal_movement", "sudden_braking", "rough_road_impact", "possible_collision")

    for cls in classes:
        for idx in range(recordings_per_class):
            rec_id = f"syn_{cls}_{idx:03d}"
            participant_id = f"part_{(idx % 12):02d}"
            t = np.arange(samples_per_recording, dtype=np.float64) * dt_ms
            base_speed = rng.uniform(8.0, 26.0)

            ax = rng.normal(0.0, 0.35, samples_per_recording)
            ay = rng.normal(0.0, 0.35, samples_per_recording)
            az = 9.80665 + rng.normal(0.0, 0.4, samples_per_recording)
            gx = rng.normal(0.0, 0.05, samples_per_recording)
            gy = rng.normal(0.0, 0.05, samples_per_recording)
            gz = rng.normal(0.0, 0.05, samples_per_recording)
            speed = np.full(samples_per_recording, base_speed) + rng.normal(0.0, 0.2, samples_per_recording)
            labels = ["normal_movement"] * samples_per_recording

            if cls == "normal_movement":
                # Gentle cornering & lane changes
                turn_amp = rng.uniform(0.5, 2.5)
                ay += turn_amp * np.sin(np.linspace(0, 2 * np.pi, samples_per_recording))
                gz += 0.25 * np.sin(np.linspace(0, 2 * np.pi, samples_per_recording))

            elif cls == "sudden_braking":
                ev_start = int(rng.integers(35, 65))
                ev_len = int(rng.integers(18, 30))
                ev_end = min(samples_per_recording, ev_start + ev_len)
                decel = rng.uniform(6.5, 11.5)
                ax[ev_start:ev_end] -= decel + rng.normal(0.0, 0.8, ev_end - ev_start)
                gy[ev_start:ev_end] += rng.uniform(0.15, 0.45)
                for k in range(ev_start, samples_per_recording):
                    frac = min(1.0, (k - ev_start) / max(1, ev_end - ev_start))
                    speed[k] = max(0.0, base_speed * (1.0 - 0.75 * frac))
                for k in range(ev_start, ev_end):
                    labels[k] = "sudden_braking"

            elif cls == "rough_road_impact":
                # Pothole or speed bump: sharp vertical/lateral impulse (1-5 samples), occasional driver brake tap
                ev_center = int(rng.integers(40, 80))
                width = int(rng.integers(2, 6))
                peak_z = rng.uniform(14.0, 31.0)
                for k in range(ev_center, min(samples_per_recording, ev_center + width)):
                    decay = 1.0 - (k - ev_center) / max(1, width)
                    az[k] += peak_z * decay * rng.choice([-1.0, 1.0])
                    ax[k] += rng.uniform(-9.0, 6.0)
                    ay[k] += rng.uniform(-7.0, 7.0)
                    gx[k] += rng.uniform(-1.6, 1.6)
                    gy[k] += rng.uniform(-1.1, 1.1)
                    labels[k] = "rough_road_impact"
                if rng.random() < 0.35:
                    for k in range(ev_center, min(samples_per_recording, ev_center + 14)):
                        speed[k] = max(2.0, speed[k] - 0.35 * (k - ev_center))

            elif cls == "possible_collision":
                ev_center = int(rng.integers(40, 75))
                ev_len = int(rng.integers(4, 12))
                ev_end = min(samples_per_recording, ev_center + ev_len)
                peak_x = rng.uniform(18.0, 52.0) * rng.choice([-1.0, 1.0])
                peak_y = rng.uniform(10.0, 36.0) * rng.choice([-1.0, 1.0])
                peak_z = rng.uniform(9.0, 26.0)
                for k in range(ev_center, ev_end):
                    env = np.exp(-0.35 * (k - ev_center))
                    ax[k] += peak_x * env
                    ay[k] += peak_y * env
                    az[k] += peak_z * env
                    gx[k] += rng.uniform(1.1, 5.0) * env * rng.choice([-1.0, 1.0])
                    gy[k] += rng.uniform(0.9, 4.5) * env * rng.choice([-1.0, 1.0])
                    gz[k] += rng.uniform(0.9, 4.5) * env * rng.choice([-1.0, 1.0])
                    labels[k] = "possible_collision"
                for k in range(ev_center, samples_per_recording):
                    frac = min(1.0, (k - ev_center) / 8.0)
                    drop_ratio = rng.uniform(0.65, 0.96)
                    speed[k] = max(0.0, base_speed * (1.0 - drop_ratio * frac))

            speed = np.clip(speed, 0.0, 60.0)
            for i in range(samples_per_recording):
                all_rows.append(
                    {
                        "recording_id": rec_id,
                        "participant_id": participant_id,
                        "t_ms": float(t[i]),
                        "accel_x": float(ax[i]),
                        "accel_y": float(ay[i]),
                        "accel_z": float(az[i]),
                        "gyro_x": float(gx[i]),
                        "gyro_y": float(gy[i]),
                        "gyro_z": float(gz[i]),
                        "speed_mps": float(speed[i]),
                        "label": labels[i],
                    }
                )

    return pd.DataFrame(all_rows)
