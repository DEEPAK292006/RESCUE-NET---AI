# RescueNet AI — AI Model Report

> **Model-Evaluation Disclosure:** Metrics below were measured on held-out **synthetic** recordings (`GroupShuffleSplit` by `recording_id`). They demonstrate pipeline reproducibility and feature separation on controlled scenarios, **not** real-world crash recall or field false-positive rates.

---

## 1. Problem Formulation & Supported Classes

RescueNet AI classifies 3-second sliding windows (`60` samples @ `20 Hz`, `step = 30` samples, gap-split at `> 300 ms`) across four classes supported by the training data:

1. `normal_movement` — cruising, lane changes, gentle cornering.
2. `sudden_braking` — sustained longitudinal deceleration and speed reduction without multi-axis severe impact spikes.
3. `rough_road_impact` — brief vertical/lateral pothole or speed-bump impulses with rapid recovery.
4. `possible_collision` — severe multi-axis acceleration impulse, high angular velocity, and abrupt speed drop.

---

## 2. Feature Engineering & Preprocessing (`services/ai-engine/src/rescuenet_ai/preprocessing.py`)

Each window is validated for finite values and converted into 18 domain-grounded physical and statistical features (persisted in `artifacts/preprocessing_config.json`):
- Acceleration dynamics: `peak_linear_accel_mss`, `mean_accel_mag_mss`, `std_accel_mag_mss`, `p95_linear_accel_mss`, `max_jerk_mss_s`, `rms_linear_accel_mss`, `accel_x_abs_max`, `accel_y_abs_max`, `accel_z_dyn_abs_max`
- Rotational motion: `max_gyro_rps`, `mean_gyro_rps`, `std_gyro_rps`
- Kinematics & duration: `mean_speed_mps`, `min_speed_mps`, `speed_drop_mps`, `high_impact_samples` (`>= 20 m/s²`), `moderate_impact_samples` (`8–20 m/s²`), `dt_mean_ms`

---

## 3. Dataset Split & Leakage Prevention

- **Total recordings:** `240` controlled synthetic recordings (`60` per class, `120` samples each @ `20 Hz`).
- **Total windows:** `720` (`normal_movement`: 299, `sudden_braking`: 171, `rough_road_impact`: 122, `possible_collision`: 128).
- **Split strategy:** `GroupShuffleSplit(test_size=0.25, random_state=2027)` grouped strictly by `recording_id` (`180` train groups / `540` train windows; `60` test groups / `180` test windows). Zero group overlap is asserted in code and unit tests.

---

## 4. Model Comparison Results (Held-Out Synthetic Split)

*(Source: `services/ai-engine/artifacts/evaluation_report.json`, trained `2026-12-15`)*

| Model | Accuracy | Macro Precision | Macro Recall | Macro F1 | Collision FPR | Collision FNR |
|---|---|---|---|---|---|---|
| **Random Forest Baseline** (Selected) | `1.0000` | `1.0000` | `1.0000` | `1.0000` | `0.0000` | `0.0000` |
| **XGBoost Classifier** | `1.0000` | `1.0000` | `1.0000` | `1.0000` | `0.0000` | `0.0000` |
| **MLP Neural Baseline** | `0.9944` | `0.9922` | `0.9914` | `0.9916` | `0.0000` | `0.0345` |

### Why Random Forest / Gradient Boosted Trees over Deep Sequence Models Here?
As verified in Phase 1 research on Repo 2 (`safetraq-ml-pipeline`), raw-sequence deep models trained solely on synthetic data suffer severe domain shift (or require brittle `100x` empirical gains as seen in Repo 1). On `720` tabular physics-engineered windows, `StandardScaler + RandomForestClassifier` is deterministic, fast (`<2 ms` per inference), interpretable, and pairs cleanly with explicit physical decision gates:
- **Stationary suppression:** `peak_linear_accel < 1.2 m/s²`, `max_gyro < 0.25 rad/s`, `mean_speed < 0.8 m/s`.
- **Impact + confidence gate:** Escalation countdown triggers only when `predicted_class == "possible_collision"`, `peak_linear_accel >= 24.0 m/s²`, and `confidence >= 0.70`, followed by a mandatory **10-second user confirmation countdown**.

---

## 5. Limitations & Safety Disclaimers

1. High synthetic accuracy (`0.994–1.000`) reflects controlled physical separation in simulated recordings and **does not establish real-world accuracy**.
2. Real-world phone drops, rough off-road terrain, and diverse vehicle mounts require naturalistic driving & pothole validation (as demonstrated by Repo 2's `25.5%` pothole false-alarm finding).
3. Confidence scores are probability estimates, never medical or legal proof of a collision.
