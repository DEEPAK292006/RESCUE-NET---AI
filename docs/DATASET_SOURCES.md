# RescueNet AI — Dataset Sources & Provenance

## 1. Primary Training & Evaluation Dataset (Synthetic Controlled)

- **Name:** RescueNet Controlled Synthetic Road-Event Dataset (`services/ai-engine/src/rescuenet_ai/dataset.py`)
- **Type:** **100% Synthetic / Controlled Simulation** (explicitly labelled `synthetic_controlled`).
- **License:** Original project code (MIT-compatible).
- **Generation Parameters:**
  - Seed: `2027`
  - Sampling frequency: `20 Hz` (`50 ms` interval)
  - Recordings: `240` recordings (`60` per class across `normal_movement`, `sudden_braking`, `rough_road_impact`, `possible_collision`), assigned across `12` simulated participant IDs.
  - Physical conventions: `accel_z` baseline `9.80665 m/s²` (gravity-inclusive proper acceleration), gyroscope in `rad/s`, GPS speed in `m/s`.

## 2. Reference Datasets Researched in Phase 1

| Dataset | Reference Source | Status & License | Usage in RescueNet AI |
|---|---|---|---|
| `Crash_Detection_App/data/` | Repo 1 (`AHDABOSAMA/Crash_Detection_App`) | Synthetic CARLA/scripted CSVs; no license file | **Not imported**; studied scale mismatch (`TRAIN_MIN/MAX`) only |
| `safetraq-ml-pipeline/data/sample/` | Repo 2 (`AHDABOSAMA/safetraq-ml-pipeline`) | 12 small legacy synthetic CSVs (MIT) | Referenced schema & scenario naming |
| `youssefashraf57/crash-data`, `crash-data1`, `real-data` | Kaggle (referenced by Repo 2) | External Kaggle datasets; license unspecified | **Not redistributed**; key sim-to-real false-positive findings cited in `REPOSITORY_RESEARCH.md` |
| `road-sensor-logger/docs/sample-recording.csv` | Repo 3 (`Kyree-Yang/road-sensor-logger`) | Real HONOR ELZ-AN10 desk recording (MIT) | Referenced CSV clock-alignment contract (`t_mono_ns`, `t_utc_ms`) |

## 3. Data Separation Commitment

RescueNet AI strictly separates **synthetic training/demo recordings** from **real-world sensor captures**:
- All demo records carry `is_simulated = true`.
- Synthetic-trained evaluation metrics are never presented as real-world crash recall.
- No unsafe physical crash-testing instructions are distributed anywhere in this repository.
