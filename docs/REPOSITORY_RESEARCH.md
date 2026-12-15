# RescueNet AI — Repository Research & Reverse Engineering Report

> **Phase 1 Deliverable** | Road Safety Innovation Challenge & Hackathon 2027 (Theme 3 — Emergency Care that Saves Crash Victims)  
> **Scope:** Independent source-code inspection of the seven reference repositories specified in the project brief. Every finding below was verified directly against actual repository files (or verified unavailable via GitHub HTTP/Git checks).

---

## 1. Executive Summary & Availability Verification

| # | Repository | URL | Availability | License | Reuse Policy for RescueNet AI |
|---|---|---|---|---|---|
| 1 | `Crash_Detection_App` (SafeTraq Android) | `https://github.com/AHDABOSAMA/Crash_Detection_App` | Cloned & inspected | **None specified** (no `LICENSE` file; README references upstream `John19110/Crash-Detection-GP-Project-`) | **Reference only — no code copying.** Implement independently and credit as architectural reference. |
| 2 | `safetraq-ml-pipeline` | `https://github.com/AHDABOSAMA/safetraq-ml-pipeline` | Cloned & inspected | **MIT License** (© 2026 Ahdab Osama) | Architecture/patterns referenced; independent pipeline implementation with proper attribution. |
| 3 | `road-sensor-logger` | `https://github.com/Kyree-Yang/road-sensor-logger` | Cloned & inspected | **MIT License** (© 2026 Ruikai Yang) | Reference for native Expo Module sensor architecture; independent implementation with attribution. |
| 4 | `Emergency-Coordination-System` | `https://github.com/Kartikharitwal/Emergency-Coordination-System` | Cloned & inspected | **MIT License** (`backend/package.json` & `README.md`) | Reference for RBAC, audit logging, and coordination schema; independent FastAPI/Postgres implementation. |
| 5 | `CodeBlue` | `https://github.com/CtrlAltDuo/CodeBlue` | Cloned & inspected | **GNU GPL v3.0** (`LICENSE`) | **STRICT REFERENCE ONLY — DO NOT COPY CODE.** Copyleft GPLv3 conflicts with permissive/original codebase; study UX & dispatch flows only. |
| 6 | `emergency-route-coordinator` | `https://github.com/Theani7/emergency-route-coordinator` | **Unavailable (404 / Repository not found)** | Unknown (inaccessible) | Verified unavailable via `git clone` and GitHub API (`404`). No features invented; OSRM + FastAPI routing designed independently from OSRM specs. |
| 7 | `medialert-network` | `https://github.com/seppam/medialert-network` | Cloned & inspected | **MIT License** (© 2026 Muhamad Septian Pamungkas) | Reference for specialist-aware hospital matching & real-time capacity updates; independent Postgres-backed implementation. |

---

## 2. Detailed Repository Analyses

### Repository 1 — `Crash_Detection_App` (SafeTraq Android App)

- **Project Purpose:** Android driving-safety companion app that monitors smartphone IMU + GPS speed in a foreground service, runs on-device TensorFlow Lite inference, triggers a 10-second multimodal alert countdown, and sends SMS SOS messages with Google Maps links and Firestore crash logs.
- **Technology Stack:**
  - **Language/Platform:** Java 11, Android SDK (`compileSdk 36`, `targetSdk 36`, `minSdk 26`), Gradle 9.1.0, AGP 9.0.1.
  - **Libraries:** AndroidX AppCompat 1.7.1, Material 1.13.0, Lifecycle ViewModel/SavedState 2.8.7, TensorFlow Lite `2.17.0`, OkHttp `4.12.0`, Google Play Services Location `21.0.1`, Firebase BOM `34.9.0` (Auth, Firestore, Analytics).
  - **ML / Web Artifacts:** Python scripts (`scripts/1..4_*.py`), bundled `.tflite` models & `scaler_params*.json`, static Next.js export (`website/deploy/`).
- **Architecture & Key Modules (`android/app/src/main/java/com/gp/crashdetector/`):**
  - **UI Activities:** `LoginActivity`, `RegisterActivity` (requires verified email), `MainActivity`, `SettingsActivity` (up to 2 emergency contacts), `AccountActivity`, `EmergencyGuideActivity` (Egypt speed dials 123/122/180).
  - **Services & Receivers:** `DrivingMonitorService` (foreground service collecting IMU + `FusedLocationProviderClient` speed), `SosForegroundService`, `CrashAlertActionReceiver`.
  - **Detection Core:** `CrashDetectionEngine`, `CrashDetectionConstants`, `CrashModelFactory` (chooses `CrashDetectorModel` `[60, 7]` when gyro exists, or `AccelSpeedCrashDetectorModel` `[60, 4]` when absent), `SensorPreprocessor`, `AccelSpeedSensorPreprocessor`.
  - **Alert & SOS:** `CrashAlertCoordinator` (singleton orchestrating `VoiceAlertManager` TTS, `CrashVibrationManager`, `FlashlightBlinkManager`, high-priority alarm notification, 10 s `CountDownTimer`, and `CrashAlertStateStore` persistence across process death), `SosExecutor`, `SmsSendHelper`.
  - **Data & POI:** `UserProfileRepository`, `CrashRecordRepository` (Firestore `users/{uid}/crashes/{crashId}`), `TrafficDepartmentFinder` (reads `assets/traffic_departments.csv` and optionally queries OpenRouteService Matrix API).
- **Key Algorithms & Logic (`CrashDetectionConstants.java`, `CrashDetectionEngine.java`, `SensorPreprocessor.java`):**
  - **Windowing:** `WINDOW_SIZE = 60` samples at `SAMPLE_INTERVAL_MS = 50 ms` (~20 Hz, 3 s window).
  - **Preprocessing Bridge (`SensorPreprocessor.java`):**
    1. Records raw linear acceleration magnitude `|a - [0, 0, g]|` into a 60-sample circular buffer for physical impact gating.
    2. Deadzone filter (`ACCEL_EPSILON_MSS = 0.60`, `GYRO_EPSILON_RPS = 0.08`).
    3. 10-sample moving average (`SMOOTH_WINDOW = 10`).
    4. Empirical gain multiplication (`GAIN_AX = 100.0`, `GAIN_AY = 130.0`) and clamping to `TRAIN_MIN`/`TRAIN_MAX` (`[-47191, +45140]`!) because the model was trained on CARLA synthetic data whose accelerometer standard deviations were ~2,473–3,279.
    5. Z-score normalization inside `CrashDetectorModel` using `scaler_params.json`.
  - **Confirmation Gates:**
    - Stationary suppression (`avgLin < 1.00 m/s²` and `avgGyro < 0.20 rad/s` forces display probability to `0%`).
    - Trigger requires: `rawProbability >= 0.95` **AND** `peakImpact >= 24.0 m/s²` **FOR** `3` consecutive frames (`CRASH_CONFIRM_FRAMES = 3`).
    - Countdown: `10_000 ms` before `SosForegroundService` dispatches SMS and logs to Firestore.
- **Weaknesses, Simulated Elements & Limitations:**
  - **Synthetic training data mismatch:** Model was trained on synthetic/CARLA data with non-physical acceleration ranges (`~45,000`), requiring brittle hardcoded gains (`100x/130x`) to produce non-zero Z-scores on real phones.
  - **No unified coordination backend:** Sends SMS to personal contacts and writes a Firestore log; no ambulance routing, no EOC dashboard, no hospital readiness/notification loop.
  - **Android-only & Egypt-specific static CSV:** `traffic_departments.csv` is local static data; iOS is unsupported.
  - **No license file:** Cannot reuse code.
- **Planned Original Implementation in RescueNet AI:**
  - Independently build a multi-gate confirmation flow (ML probability + physical impact gate + consecutive frames + 10 s countdown with "I'm Safe" / "Request Emergency Help"), dual gyro/no-gyro support, and alert state persistence—backed by a FastAPI + Supabase coordination pipeline instead of SMS-only alerts.

---

### Repository 2 — `safetraq-ml-pipeline`

- **Project Purpose:** Reproducible ML data-preparation, model comparison, and real-driving stress-testing pipeline for smartphone-sensor crash detection (graduation project ML component complementing Repo 1).
- **Technology Stack:**
  - Python `>=3.10,<3.13`, NumPy, Pandas, scikit-learn, TensorFlow/Keras, TensorFlow Lite, pytest (25 unit tests under `tests/`), GitHub Actions CI (`.github/workflows/tests.yml`).
- **Architecture & Modules:**
  - `src/safetraq/data_validation.py`: Validates required sensor columns (`accel_x..z`, `gyro_x..z`, `label`), finiteness, and binary labels `[0, 1]`.
  - `src/safetraq/windowing.py`: `create_windows()` generates `(n_windows, 60, 7)` float32 arrays per `segment_key` with `step_size=30` (50% overlap) and `window.max() > 0` labeling, preserving `groups` array.
  - `src/safetraq/splitting.py`: `split_by_group()` wraps `GroupShuffleSplit(test_size=0.2, random_state=68)` ensuring windows from the same recording segment never appear in both train and test.
  - `src/safetraq/scaling.py`: Fits `StandardScaler` on training data only.
  - `notebooks/01_data_pipeline_and_models.ipynb`: Full comparison across 8 models (RF, CNN+GRU, CNN+LSTM, CNN, CNN+SVM, LSTM, SVM, KNN) on 6,830 simulated windows (3,383 normal / 3,447 crash) + false-alarm stress test on 22 real driving sessions (9,217 windows).
  - `models/deployment/{cnn_gru,accel_speed}/`: Exported `.tflite` + `scaler_params.json`.
  - `scripts/original/`: Legacy 500-step (`100 Hz`, 5 s) synthetic generator and CNN+LSTM prototype (kept for history; flagged in `docs/model_cards.md` for test-set leakage during early stopping).
- **Key Findings & Algorithms:**
  - **Sim-to-Real Failure Discovery:** On the simulated split, Random Forest scored highest (`0.805` accuracy, `0.825` F1, `0.915` ROC-AUC) vs. CNN+GRU (`0.783` accuracy, `0.806` F1). However, on 22 real driving sessions (zero crashes), **Random Forest flagged 100% of windows as crashes**, whereas CNN+GRU flagged `5.4%` overall (`0.2%` standard driving, `0.6%` speed bumps, `25.5%` potholes).
  - **Time-gap segmentation:** Splits continuous logs whenever `dt > 0.3 s` before windowing so windows never bridge gaps.
  - **Outlier clipping:** Clips each channel to `[0.1%, 99.9%]` percentiles.
- **Weaknesses & Limitations:**
  - Training data (`youssefashraf57/crash-data`, `crash-data1` on Kaggle) is **simulated** and Kaggle-hosted (not committed locally; only 12 small legacy sample CSVs in `data/sample/`).
  - Real-driving dataset (`youssefashraf57/real-data`) contains **no actual crashes**—only false-positive rates are measured in real life, never real crash recall.
  - Deep models' `validation_split=0.2` for early stopping is not group-aware across overlapping windows.
  - `crash_detector.tflite` in `models/training/` fails standard TFLite initialization due to `FlexTensorListReserve` (`SELECT_TF_OPS`), documented honestly in `docs/model_cards.md`.
- **Planned Original Implementation in RescueNet AI:**
  - Build `services/ai-engine/` with group-aware splitting (`GroupShuffleSplit` / `StratifiedGroupKFold`), explicit feature-validation contracts, reproducible Random Forest baseline + XGBoost + optional PyTorch/Keras sequence comparison, multi-class support (`normal_movement`, `sudden_braking`, `rough_road_impact`, `possible_collision`) where supported by labeled data, full confusion matrices & FP/FN rates, and explicit separation of synthetic vs. real-world metrics.

---

### Repository 3 — `road-sensor-logger`

- **Project Purpose:** High-frequency (100–415 Hz) React Native (Expo) mobile sensor + GPS logger with hardware monotonic clock alignment, CSV recording, live rate/jitter telemetry, and system share export.
- **Technology Stack:**
  - React Native `0.86.2`, Expo `~57.0.15`, TypeScript `~6.0.3`, custom native Expo Module (`modules/sensor-logger`), `expo-sharing`, `expo-keep-awake`, JUnit tests (Android), Python `tools/imu_check.py`.
- **Architecture & Key Modules:**
  - `src/useRecorder.ts`: Thin React hook managing UI state, Android runtime permissions (`POST_NOTIFICATIONS`, `ACCESS_FINE_LOCATION`), `AppState` background notes, and subscribing **only** to a `2 Hz` `onStats` native snapshot.
  - `modules/sensor-logger/android/.../SensorRecorder.kt`: Singleton capture engine running on a dedicated `HandlerThread` (`THREAD_PRIORITY_URGENT_AUDIO`). Writes allocation-free fixed-point CSV (`CsvFormat.kt`) to a 64 KB `BufferedWriter` flushed every `1 s`.
  - `CaptureService.kt`: Android foreground service (`location|specialUse`) + partial `WakeLock` (`START_NOT_STICKY`) keeping sensor listeners alive during screen-off and app-swipe.
  - `IntervalStats.kt`: Pure unit-tested window/session rate, `p99` delta-t, gap (`dt > 1.5 * T`), and drop estimation math.
  - `modules/sensor-logger/ios/SensorLoggerModule.swift`: `CMMotionManager` + `CMDeviceMotion` (100 Hz cap, axes converted/negated to match Android convention) + `CLLocationManager` (1 Hz); flushes and notes gap on background.
- **Key Engineering Patterns:**
  - **Dual-path bridge isolation:** Never streams per-sample IMU events over the React Native JS bridge (which saturates at ~200 events/s); native owns capture, windowing, and buffering, emitting only `2 Hz` summary snapshots (`Stats`) to JS.
  - **Unified monotonic clock (`elapsedRealtimeNanos`):** Stamps IMU events (`SensorEvent.timestamp`) and GPS fixes (`Location.getElapsedRealtimeNanos()`) on the same monotonic timeline, plus `c` clock-anchor rows every `10 s` to detect NTP wall-clock steps (`0.06 ppm` drift measured over 19 min on HONOR ELZ-AN10).
- **Weaknesses & Limitations:**
  - **Cannot run in Expo Go:** Custom native module requires `npx expo prebuild` and a development/release build.
  - **iOS unproven on hardware:** Compile-verified only; iOS suspends `CoreMotion` in background unless piggy-backed on background location updates.
  - **No moving-vehicle run yet** and no backend upload/inference integration.
- **Planned Original Implementation in RescueNet AI:**
  - Design `apps/mobile/` using Expo Router + TypeScript with a dual-tier sensor strategy: an Expo-managed `expo-sensors` / `expo-location` fallback path (20 Hz target, compatible with Expo Go / standard dev builds, explicitly reporting actual achieved Hz) plus documented native module architecture (`HandlerThread` + foreground service) for high-rate production dev builds, offline SQLite/AsyncStorage buffering with idempotent replay, and honest OS lifecycle reporting (never displaying "Protection Active" when sensors are suspended).

---

### Repository 4 — `Emergency-Coordination-System`

- **Project Purpose:** Full-stack emergency ambulance coordination backend & dashboards for bookings, triage, dispatch, hospital capacity, and audit logging.
- **Technology Stack:**
  - **Backend:** NestJS 10, TypeScript, TypeORM 0.3, PostgreSQL (plus SQLite dev support), Passport + JWT, bcrypt, Socket.IO 4.
  - **Frontend:** React + Vite + TypeScript, Leaflet, Recharts, Axios (`web/admin-dashboard`, `web/driver-dashboard`).
- **Architecture, Schema & Modules (`backend/src/`):**
  - Modules: `auth`, `users`, `hospitals`, `ambulances`, `bookings`, `dispatch`, `triage`, `dashboard`, `audit`, `realtime`.
  - Guards/Decorators: `JwtAuthGuard`, `RolesGuard`, `@Roles(...)`, `WsJwtGuard`.
  - Database Schema (`DATABASE_SCHEMA.txt`): Rich 16+ table normalized PostgreSQL design including `users`, `user_profiles`, `hospitals`, `hospital_capabilities`, `hospital_status_history`, `ambulances`, `ambulance_assignments`, `ambulance_location_logs`, `bookings`, `scheduled_requirements`, `emergency_triage`, `triage_questions`, `triage_answers`, `dispatches`, `hospital_ranking_snapshots`, `reroute_events`, `reroute_blocks`, `audit_logs`, `system_notifications`.
- **Weaknesses & Unfinished Features (Verified in Source):**
  - `TriageService.assessEmergency()` (`backend/src/triage/triage.service.ts`) is a stub returning `"Triage logic not yet implemented"`.
  - `RealtimeGateway` (`backend/src/realtime/realtime.gateway.ts`) has comments `"Phase 0: Basic connection... NO BUSINESS LOGIC"` and `handleLocationUpdate` has `// TODO: Implement location tracking in later phases`.
  - `BookingsService.autoDispatch()` uses straight-line Haversine distance (`calculateDistance`) with no road network routing or operator confirmation gate.
  - `DispatchService.updateStatus()` bypasses ownership checks (`// Allow all drivers to update dispatches for now`), creating a security gap.
- **Planned Original Implementation in RescueNet AI:**
  - Independently implement the normalized relational schema (16 core tables in Supabase PostgreSQL with UUIDs, FKs, indexes, enums, and verified RLS policies) inside **FastAPI + Pydantic**, implementing real RBAC enforcement on every endpoint, real audit logging, real OSRM routing, and real persisted-before-broadcast WebSocket/Realtime events.

---

### Repository 5 — `CodeBlue`

- **Project Purpose:** Real-time emergency dispatch and ambulance tracking web platform with citizen SOS, live operations map, driver app, hospital fleet portal, and operational analytics.
- **Technology Stack:**
  - **Client:** React 19, Vite, TypeScript, Tailwind CSS, React-Leaflet (CartoDB dark tiles), Recharts, Socket.IO client.
  - **Server:** Node.js, Express, TypeScript, `pg` (PostgreSQL), Socket.IO, bcryptjs, JWT.
  - **Shared:** `shared/types.ts` (npm workspaces).
- **Key Workflows & UI Patterns:**
  - **Citizen (`/citizen`):** One-tap SOS request with geolocation, live assigned ambulance tracking & ETA.
  - **Admin Map (`/admin-map`):** Full-screen dark map with live ambulance status markers, pulsing incident markers, historical heatmap overlay (`Circle` clusters), and hotspot preposition zones (`ROUND(lat, 2), ROUND(lng, 2)`).
  - **Driver (`/driver`):** 10-second full-screen dispatch accept/reject countdown overlay, current ETA display, geolocation `watchPosition` streaming, and status toggles (`available`, `occupied`).
  - **Hospital (`/hospital`, `/hospital-onboarding`):** Bed/ICU counts, fleet registration, driver onboarding.
  - **Analytics (`/analytics`):** SQL aggregations for response time by district, 30-day call volume, and per-ambulance utilization.
- **Weaknesses, Simulated Elements & Critical Legal/Security Findings:**
  - **LICENSE IS GPL-3.0:** Copyleft license; **zero code may be copied** into RescueNet AI.
  - **Missing AuthZ on Core Routes:** `server/src/routes/calls.ts` and `ambulances.ts` do **not** apply `authenticateToken`—unauthenticated callers can create calls, reassign dispatches, or mutate ambulance locations/statuses!
  - **Simulated/Naive Dispatch:** `dispatchEngine.ts` uses Haversine straight-line distance divided by hardcoded `40 km/h` (`Math.round((distance / 40) * 60)`) and auto-dispatches immediately without human operator verification.
  - **Seeded Demo Coordinates:** `server/src/seed.ts` places 3 New Delhi hospitals and 5 ambulances with random `±0.01°` jitter.
- **Planned Original Implementation in RescueNet AI:**
  - Independently build a Next.js App Router + Tailwind + customized shadcn/ui web platform following an **Apple-inspired light enterprise design system** (strictly avoiding CodeBlue's dark neon pulsing UI), adding strict server-side RBAC + RLS, operator-confirmed ambulance assignment (separating *recommendation* from *assignment*), OSRM routing, and explicit `SIMULATED` badges in Demo Mode.

---

### Repository 6 — `emergency-route-coordinator`

- **URL:** `https://github.com/Theani7/emergency-route-coordinator`
- **Verification Result:** **UNAVAILABLE / NOT FOUND.**
  - `git clone --depth 1 https://github.com/Theani7/emergency-route-coordinator.git` returned `remote: Repository not found`.
  - GitHub REST API `GET https://api.github.com/users/Theani7/repos` returned `404 Not Found`.
  - Web search confirmed no accessible public repository under `Theani7/emergency-route-coordinator`.
- **Risk & Mitigation:**
  - Cannot inspect source code, schemas, or Flutter/FastAPI patterns from this repo (and per protocol, no features are fabricated).
  - **Mitigation:** RescueNet AI's `services/api/` FastAPI routing subsystem will be engineered independently against the official **OSRM HTTP API (`/route/v1/driving/{lon1},{lat1};{lon2},{lat2}?overview=full&geometries=geojson`)** specification, with structured error handling, timeout protection, explicit Haversine straight-line fallback (`routing_source = "straight_line_fallback"`), and zero fabricated traffic data.

---

### Repository 7 — `medialert-network`

- **Project Purpose:** Specialist-aware hospital capacity tracking and ambulance destination recommendation ("Waze for ambulances" hackathon prototype).
- **Technology Stack:**
  - **Monorepo:** npm workspaces (`apps/web`, `server`, `packages/shared`).
  - **Web:** Next.js 15, React 19, TypeScript.
  - **Server:** Express, Socket.IO, Vitest + Supertest (16 passing tests).
- **Storage Verification (CRITICAL):**
  - **100% In-Memory + Fictional Data:** `server/src/store.ts` holds `hospitals: Hospital[]` and `incidents: Incident[]` in memory, initialized from `packages/shared/src/mockData.ts` (8 fictionalized Jakarta hospital records with invented bed counts, generator fuel hours, and doctor names). Restarting the server resets all state. There is **no database and no authentication**.
- **Algorithms & Workflows (`packages/shared/src/routingEngine.ts`, `server/src/routes/incidents.ts`):**
  - `routePatient(incident, hospitals)`:
    1. **Eligibility Filter:** `h.isActive`, `availableErBeds >= 1`, and `availableIcuBeds >= 1` when `detectCritical()` triggers (`severity === 'critical'`, `SpO2 < 90`, `bpSystolic < 90`, or `heartRate > 150 || < 40`).
    2. **Multi-factor Score (baseline 100):**
       - Distance penalty: `-min(distanceKm * 2, 30)` (Haversine, fixed `30 km/h` ETA).
       - ER capacity ratio: `+20 * (availER / totalER)`.
       - ICU capacity ratio (if critical): `+15 * (availICU / totalICU)`.
       - Matching specialist on duty (`cardiology`, `neurology`, `orthopedics`, `trauma`, `respiratory`, `pediatric`): `+25` if available, `-15` if missing.
       - Backup generator `> 6h` fuel: `+10`.
    3. Returns `recommended` + top 3 `alternatives`, each with human-readable `reasons[]`.
  - **Live Events:** `hospital:capacity_change`, `incident:new`, `incident:arrived`, `alert:mass_casualty`, `state:reset`.
- **Weaknesses & Limitations:**
  - In-memory only; no persistence, no hospital staff authentication, no acknowledgment workflow (incident creation auto-reserves a bed without hospital confirmation), Haversine ETA only, and unvalidated illustrative scoring weights.
- **Planned Original Implementation in RescueNet AI:**
  - Independently implement a persistent Supabase-backed hospital capability & capacity module with explicit `last_updated_at` and `integration_status` (`verified`, `self_reported`, `stale`, `not_connected`), showing `"Unknown / Not connected"` when unverified; separate recommendation from notification and explicit **hospital staff acknowledgment**; and combine OSRM road ETA with declared trauma capabilities.

---

## 3. Architecture Comparison Matrix

| Dimension | Repo 1 (`Crash_Detection_App`) | Repo 2 (`safetraq-ml-pipeline`) | Repo 3 (`road-sensor-logger`) | Repo 4 (`Emergency-Coordination-System`) | Repo 5 (`CodeBlue`) | Repo 6 (`emergency-route-coordinator`) | Repo 7 (`medialert-network`) | **RescueNet AI (Target)** |
|---|---|---|---|---|---|---|---|---|
| **Mobile** | Native Java Android | N/A | Expo + Custom Native Kotlin/Swift | N/A (Vite web only) | Web Citizen/Driver views | Unavailable | N/A (Next.js form) | **Expo Router TS (iOS-first + Android)** |
| **Web** | Static Next.js landing | N/A | N/A | React + Vite | React + Vite | Unavailable | Next.js 15 App Router | **Next.js App Router + Tailwind + shadcn/ui** |
| **Backend** | None (Firebase SDK direct) | N/A | None (local CSV share) | NestJS + TypeORM | Express + `pg` | Unavailable | Express (in-memory) | **Python FastAPI + Pydantic + OpenAPI** |
| **Database** | Cloud Firestore | Local CSV / Kaggle | Local CSV files | PostgreSQL / SQLite | PostgreSQL (Supabase) | Unavailable | **In-memory only** | **Supabase PostgreSQL + RLS + Migrations** |
| **Realtime** | Firestore listeners / Broadcasts | N/A | Native `2 Hz` `onStats` | Socket.IO (stubbed) | Socket.IO | Unavailable | Socket.IO | **WebSocket + Supabase Realtime (persist-first)** |
| **AI / ML** | On-device TFLite `[60,7]` & `[60,4]` | 8-model comparison + real stress test | None | Triage stub | None | Unavailable | Rule-based scoring | **RF + XGBoost + Optional Sequence, Group-Split, FastAPI** |
| **Routing** | ORS Matrix (optional) + Haversine | N/A | N/A | Haversine | Haversine (`40 km/h`) | Unavailable | Haversine (`30 km/h`) | **OSRM Road Geometry + Explicit Haversine Fallback** |
| **Auth & Security** | Firebase Auth + Email Verify | N/A | Local permissions | JWT + `@Roles()` (partial gaps) | JWT (missing on core routes!) | Unavailable | **None** | **Supabase/JWT + Strict RBAC + RLS + Idempotency** |

---

## 4. Technical Risk Register

| Risk ID | Risk Description | Source Evidence | Mitigation in RescueNet AI |
|---|---|---|---|
| **R-01** | **Sim-to-Real ML False Positives:** Models trained on synthetic data trigger excessive false alarms on potholes/speed bumps or fail completely due to scale mismatch. | Repo 1 (`100x` gain hack), Repo 2 (RF 100% FP on 22 real sessions; CNN+GRU 25.5% FP on potholes). | Use `GroupShuffleSplit`, raw physical impact gates (`m/s²` + duration), multi-class distinction (`rough_road_impact` vs `possible_collision`), mandatory 10 s user confirmation countdown, and honest disclosure that synthetic metrics do not establish real-world recall. |
| **R-02** | **JS Bridge Saturation & Background OS Suspension:** High-rate IMU polling in React Native JS can lag UI; iOS suspends sensors in background; Expo Go cannot load custom native modules. | Repo 3 (`SensorRecorder.kt` vs `SensorLoggerModule.swift`). | Default to battery-conscious `20 Hz` (`50 ms`) sampling with `expo-sensors` + offline buffer for universal dev builds; document native `HandlerThread` upgrade path; strictly tie UI status ("Protection Active") to active foreground/authorized OS lifecycle state. |
| **R-03** | **GPL-3.0 License Contamination:** Copying code from Repo 5 (`CodeBlue`) would obligate GPLv3 licensing. | Repo 5 `LICENSE`. | Zero code copied from Repo 5 or Repo 1 (unlicensed). 100% original implementation in FastAPI + Next.js + Expo. |
| **R-04** | **Unverified / Stale Hospital Capacity:** Treating mock or stale bed counts as live capacity misleads dispatchers. | Repo 7 (`mockData.ts`, in-memory `Store`). | Add `capacity_status`, `capacity_updated_at`, and `integration_status` (`verified`, `self_reported`, `stale`, `not_connected`) to `hospitals`; display `"Unknown / Not connected"` unless backed by a fresh verified record. |
| **R-05** | **Missing Repo 6 Reference & OSRM External Downtime:** `Theani7/emergency-route-coordinator` is 404; public OSRM API can rate-limit or fail. | `git clone` & GitHub 404; OSRM reliability constraints. | Independently implement OSRM `route/v1/driving` client with timeout, circuit-breaker, and explicitly labelled `straight_line_fallback` (`is_estimate = true`, never inventing traffic). |
| **R-06** | **Broken AuthZ / Unprotected Dispatch Endpoints:** Reference backends left core endpoints unauthenticated or bypassed ownership checks. | Repo 5 `calls.ts`, Repo 4 `dispatch.service.ts`. | Enforce server-side RBAC dependency on every FastAPI route + PostgreSQL RLS + `Idempotency-Key` on incident creation/assignment + automated AuthZ tests. |
| **R-07** | **Notification & Realtime Delivery Loss:** Network drops during an emergency can lose SOS alerts or duplicate incidents. | Mobile offline constraints + Repo 4/5 Socket gaps. | Persist DB events + `incident_timeline` **before** broadcasting; queue offline mobile SOS/sensor payloads with deterministic `idempotency_key` for safe replay. |
