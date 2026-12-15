# RescueNet AI — Feature Mapping Matrix

> **Phase 1 Deliverable** | Maps every verified reference capability from Repositories 1–7 to RescueNet AI's original, unified implementation across Mobile (`apps/mobile`), Web (`apps/web`), Backend (`services/api`), AI Engine (`services/ai-engine`), Database (`supabase/`), and Shared Packages (`packages/`).

---

## 1. AI Crash Detection & ML Pipeline (Refs: Repos 1 & 2)

| Reference Feature | Source Repo | Limitation in Reference | RescueNet AI Original Implementation | Target Module(s) |
|---|---|---|---|---|
| Dual sensor input (`[60, 7]` w/ gyro vs `[60, 4]` accel-only) | Repo 1 (`CrashModelFactory.java`), Repo 2 (`models/deployment/`) | Empirical `100x/130x` gain scaling hack for CARLA mismatch | Unified normalized sliding-window extractor (`60` samples @ `20 Hz` / `50 ms`) supporting 6-axis IMU + GPS speed with explicit fallback when gyro is unavailable | `services/ai-engine/src/rescuenet_ai/features.py`, `apps/mobile/src/services/sensors/` |
| Sliding-window segmentation & gap splitting (`>0.3s`) | Repo 2 (`src/safetraq/windowing.py`) | Legacy prototype had 500-step mismatch & test-set early-stopping leakage | Deterministic gap-aware segmentation + sliding windows with statistical, jerk, peak-impact, and angular-velocity features; saved `preprocessing_config.json` | `services/ai-engine/src/rescuenet_ai/preprocessing.py` |
| Leakage-free train/test splitting | Repo 2 (`src/safetraq/splitting.py`) | Single split seed `68`, binary labels only | `GroupShuffleSplit` / `StratifiedGroupKFold` keyed by `recording_id`/`participant_id` across 4 classes (`normal_movement`, `sudden_braking`, `rough_road_impact`, `possible_collision`) | `services/ai-engine/src/rescuenet_ai/splitting.py`, `train.py` |
| Model comparison & evaluation | Repo 2 (`01_data_pipeline_and_models.ipynb`) | RF had 100% FP on real driving; Keras TFLite needed `SELECT_TF_OPS` | Reproducible Random Forest baseline compared against XGBoost and lightweight 1D-CNN/GRU; full evaluation artifact (`accuracy`, `precision`, `recall`, `F1`, confusion matrix, per-class FP/FN rates) | `services/ai-engine/src/rescuenet_ai/train.py`, `evaluate.py`, `docs/AI_MODEL_REPORT.md` |
| Physical impact gate & consecutive frames (`>=24 m/s²`, `>=0.95`, `3` frames) | Repo 1 (`CrashDetectionEngine.java`, `CrashDetectionConstants.java`) | Hardcoded Java constants, no explainable summary | Configurable gate policy (`impact_threshold_mss`, `confidence_threshold`, `consecutive_frames`, `stationary_suppression`) + evidence-grounded incident summary endpoint | `services/ai-engine/src/rescuenet_ai/inference.py`, `services/api/app/routers/ai.py` |
| 10-second confirmation countdown & SOS escalation | Repo 1 (`CrashAlertCoordinator.java`) | SMS-only; no coordination center integration | Interactive Emergency Confirmation screen ("I'm Safe" / "Request Emergency Help" + countdown timer) escalating via idempotent API call to EOC + emergency contacts | `apps/mobile/app/emergency-confirmation.tsx`, `services/api/app/routers/incidents.py` |

---

## 2. Mobile Sensor & GPS Subsystem (Ref: Repo 3)

| Reference Feature | Source Repo | Limitation in Reference | RescueNet AI Original Implementation | Target Module(s) |
|---|---|---|---|---|
| Accel + Gyro + GPS unified monotonic timestamping | Repo 3 (`SensorRecorder.kt`, `CsvFormat.kt`) | Native-only Expo module (breaks Expo Go); no backend sync | Dual-mode sensor collector: Expo-managed `expo-sensors` + `expo-location` (`50 ms` / `20 Hz` interval) with monotonic timestamp alignment & documented native-module upgrade spec for `>=100 Hz` dev builds | `apps/mobile/src/services/sensors/SensorMonitor.ts` |
| Live rate/jitter diagnostics & UI decoupling | Repo 3 (`useRecorder.ts`, `IntervalStats.kt`) | Export via share sheet only | `2 Hz` UI telemetry snapshot (`actualHz`, `sampleCount`, `gpsAccuracyM`, `bufferDepth`) keeping high-rate buffering off React render path | `apps/mobile/app/(tabs)/monitor.tsx` |
| OS-honest background & permission lifecycle | Repo 3 (`README.md`, `useRecorder.ts`) | iOS background CoreMotion suspension | Explicit permission matrix screen (`Privacy & Permissions`) + honest readiness indicator on Home (never shows "Protection Active" when backgrounded/suspended or permissions missing) | `apps/mobile/app/(tabs)/index.tsx`, `apps/mobile/app/privacy-permissions.tsx` |
| Offline resilience & safe export | Repo 3 (`BufferedWriter` 1 s flush) | CSV file only, no API replay queue | Local offline event queue (SecureStore/AsyncStorage) with deterministic `idempotency_key` that replays pending SOS/incidents when connectivity returns | `apps/mobile/src/services/offline/OfflineQueue.ts` |

---

## 3. Backend, Security & Realtime Coordination (Refs: Repos 4 & 5)

| Reference Feature | Source Repo | Limitation in Reference | RescueNet AI Original Implementation | Target Module(s) |
|---|---|---|---|---|
| Modular service architecture & normalized DB schema | Repo 4 (`backend/src/`, `DATABASE_SCHEMA.txt`) | TypeORM NestJS with Phase 0 stubs; weak driver ownership check | FastAPI modular routers + service layer (`auth`, `incidents`, `ai`, `ambulances`, `hospitals`, `notifications`, `analytics`, `audit`) backed by 16-table Supabase PostgreSQL schema with UUIDs, indexes & migrations | `services/api/app/`, `supabase/migrations/0001_initial_schema.sql` |
| JWT Auth & Server-side RBAC | Repo 4 (`RolesGuard`, `@Roles()`), Repo 5 (`auth.ts`) | Repo 5 omitted auth middleware on `calls.ts` & `ambulances.ts` | Mandatory FastAPI `require_roles(...)` dependencies + Supabase JWT verification + Postgres Row Level Security (RLS) across all 5 roles (`citizen`, `ambulance_operator`, `hospital_staff`, `emergency_coordinator`, `system_admin`) | `services/api/app/core/security.py`, `supabase/migrations/0002_rls_policies.sql` |
| Audit logging & idempotency | Repo 4 (`audit_logs` table) | Partial coverage | Automatic `audit_logs` insertion on auth, incident state transitions, assignments, and hospital acks; `Idempotency-Key` enforcement on critical POST writes | `services/api/app/services/audit.py`, `idempotency.py` |
| Persist-before-broadcast Realtime | Repo 4 (`RealtimeGateway`), Repo 5 (`socket/index.ts`) | Repo 4 gateway had TODOs; Repo 5 lacked event persistence/replay | Persist `incidents` + `incident_timeline` rows to Postgres first, then broadcast typed events over FastAPI WebSockets & Supabase Realtime with reconnect catch-up | `services/api/app/routers/ws.py`, `packages/api-client/` |

---

## 4. Emergency Operations Center & Ambulance Dispatch (Refs: Repos 5 & 6*)

> *Note: Repo 6 (`Theani7/emergency-route-coordinator`) was verified unavailable (404). Routing features below are designed independently per OSRM specifications.*

| Reference Feature | Source Repo | Limitation in Reference | RescueNet AI Original Implementation | Target Module(s) |
|---|---|---|---|---|
| EOC live map, incident queue & analytics | Repo 5 (`AdminMap.tsx`, `AnalyticsDashboard.tsx`) | **GPL-3.0** (no code reuse); dark neon UI; unauthenticated routes | Original Apple-inspired light enterprise EOC (`apps/web/app/(dashboard)/eoc/`) using Leaflet/OSM + TanStack Table + Recharts + strict role auth | `apps/web/src/app/(dashboard)/eoc/page.tsx` |
| Ambulance status lifecycle & operator console | Repo 5 (`DriverApp.tsx`), Repo 4 (`DispatchService`) | Auto-accepted after 10 s; no separation of recommendation vs dispatch | Dedicated Ambulance Operator dashboard supporting `available`, `assigned`, `en_route`, `arrived_at_incident`, `transporting`, `completed`, `unavailable` + navigation handoff + Demo Mode labels | `apps/web/src/app/(dashboard)/ambulance/page.tsx` |
| Nearest ambulance recommendation & road ETA | Repo 5 (`dispatchEngine.ts`), Repo 6 (spec) | Haversine straight-line only (`40 km/h` hardcoded); auto-dispatched without coordinator | Multi-factor recommendation (`available` status, vehicle suitability, OSRM road route geometry & ETA) presented to Coordinator for explicit confirmation; labelled straight-line fallback when OSRM fails | `services/api/app/services/routing.py`, `services/api/app/routers/ambulances.py` |
| Incident timeline & evidence inspection | Repo 4 (`dispatches` timestamps), Repo 1 (`crashes`) | Fragmented across tables | Unified `incident_timeline` + incident detail drawer displaying sensor evidence, AI confidence + limitations disclaimer, verification status, assignment, and hospital ack | `apps/web/src/components/incidents/IncidentDetailPanel.tsx` |

---

## 5. Hospital Coordination & Capacity Transparency (Ref: Repo 7)

| Reference Feature | Source Repo | Limitation in Reference | RescueNet AI Original Implementation | Target Module(s) |
|---|---|---|---|---|
| Specialist-aware hospital matching | Repo 7 (`routingEngine.ts` `routePatient()`) | Fictional in-memory data; Haversine `30 km/h` ETA; illustrative weights | Postgres-backed hospital matching combining OSRM road ETA, declared trauma capabilities/departments/equipment, operator-selected requirements, and freshness-checked capacity | `services/api/app/services/hospital_matching.py` |
| Hospital capacity & readiness portal | Repo 7 (`app/page.tsx`), Repo 4 (`hospitals`) | In-memory reset on restart; no auth; assumed capacity always valid | Authenticated Hospital Staff dashboard (`apps/web/src/app/(dashboard)/hospital/`) with explicit `integration_status` & `capacity_updated_at`; displays `"Unknown / Not connected"` when missing or stale (`> 6 h`) | `apps/web/src/app/(dashboard)/hospital/page.tsx` |
| Incoming alert acknowledgment workflow | Repo 7 (`incident:new` auto-decremented beds without ack) | No human hospital confirmation before bed reservation | Explicit `hospital_notifications` lifecycle (`sent` -> `acknowledged` / `diverted` / `readiness_updated`) recorded in `incident_timeline` | `services/api/app/routers/hospitals.py` |
| Safe Demo Mode / Simulation | Repo 7 (`mass-casualty` route), Repo 5 (`seed.ts`) | Mixed mock data with production semantics | Dedicated isolated **DEMO MODE** (`is_simulated = true` flag across DB/API/UI) executing full rural motorcycle accident scenario with visible `"SIMULATED"` badges and zero real SMS/dispatch calls | `scripts/run_demo_scenario.py`, `apps/mobile`, `apps/web` |
