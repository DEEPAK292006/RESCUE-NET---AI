# RescueNet AI — System Architecture

> **Phase 2 Deliverable** | Unified ecosystem architecture, data flows, RBAC permission matrix, component map, and 4-developer parallel roadmap.

---

## 1. System Architecture Diagram

```mermaid
flowchart TB
    subgraph Clients["Client Applications"]
        Mobile["Mobile App (Expo Router + React Native TS)<br/>Sensors, GPS, Countdown, SOS, Offline Queue"]
        Web["Web Platform (Next.js App Router + Tailwind + shadcn/ui)<br/>Landing, EOC, Ambulance, Hospital, Admin"]
    end

    subgraph Packages["Shared Contracts (Monorepo Packages)"]
        Types["packages/shared-types<br/>OpenAPI-generated + Domain Types"]
        Valid["packages/validation<br/>Zod Schemas"]
        SDK["packages/api-client<br/>Typed REST + WS Client"]
    end

    subgraph Services["Backend & AI Services"]
        API["FastAPI Backend (services/api)<br/>Auth/RBAC, Incidents, Routing, Hospitals, WS"]
        AI["AI Engine (services/ai-engine)<br/>Preprocessing, RF/XGBoost/1D-CNN, Evaluation"]
        OSRM["OSRM Routing Service<br/>Road Geometry & ETA (with labelled fallback)"]
    end

    subgraph Data["Supabase Data Platform"]
        PG[("PostgreSQL + RLS<br/>16 Normalized Tables")]
        Auth["Supabase Auth / JWT"]
        RT["Supabase Realtime / WS Broadcast"]
    end

    Mobile --> SDK
    Web --> SDK
    SDK --> Types
    SDK --> Valid
    SDK -->|HTTPS REST + WSS| API
    API --> Auth
    API --> PG
    API --> RT
    API -->|Inference / Eval| AI
    API -->|Route / ETA| OSRM
```

---

## 2. End-to-End Emergency Data Flow

```mermaid
sequenceDiagram
    participant Phone as Citizen Mobile App
    participant AI as AI Engine (FastAPI)
    participant API as Coordination API (FastAPI)
    participant DB as PostgreSQL (Supabase + RLS)
    participant EOC as EOC Coordinator Web
    participant Amb as Ambulance Operator Web
    participant Hosp as Hospital Staff Web

    Phone->>Phone: Collect 20 Hz IMU + 1 Hz GPS (60-sample window)
    Phone->>AI: POST /api/v1/ai/detect (window + peak_accel + speed)
    AI-->>Phone: {classification, confidence, gate_passed, disclaimer}
    alt Gate Passed (possible_collision + impact >= 24 m/s2)
        Phone->>Phone: Start 10s Confirmation Countdown
        alt User taps "I'm Safe"
            Phone->>API: POST /api/v1/incidents (status=dismissed_safe, optional log)
        else Countdown expires OR User taps "Request Emergency Help"
            Phone->>API: POST /api/v1/incidents (Idempotency-Key, gps, sensor_evidence)
            API->>DB: Persist incident + sensor_event + ai_prediction + timeline
            API-->>EOC: WS event: incident.created
            API-->>Phone: 201 Created {incident_id}
        end
    end
    EOC->>API: GET /api/v1/ambulances/recommend?incident_id=...
    API->>OSRM: Query road distance & ETA for available units
    API-->>EOC: Ranked recommendations (is_estimate=true)
    EOC->>API: POST /api/v1/ambulances/assign (operator confirmation)
    API->>DB: Persist assignment + update status + timeline + audit_log
    API-->>Amb: WS event: ambulance.assigned
    EOC->>API: POST /api/v1/hospitals/notify (incident_id, hospital_id)
    API->>DB: Persist hospital_notification + timeline
    API-->>Hosp: WS event: hospital.notified
    Hosp->>API: POST /api/v1/hospitals/notifications/{id}/ack
    API->>DB: Update acknowledgment + timeline
    API-->>EOC: WS event: hospital.acknowledged
```

---

## 3. User Role Permission Matrix (Server-Side Enforced)

| Capability / Resource | Citizen | Ambulance Operator | Hospital Staff | Emergency Coordinator | System Admin |
|---|---|---|---|---|---|
| Register / Login / Own Profile | R/W (self) | R/W (self) | R/W (self) | R/W (self) | R/W (all) |
| Emergency Contacts & Vehicles | R/W (self) | R (assigned incident) | — | R (active incident) | R/W |
| Run AI Crash Inference (`POST /ai/detect`) | Yes | — | — | Yes | Yes |
| View AI Model Health & Eval Metrics | — | — | — | Yes | Yes |
| Create Incident / SOS (`POST /incidents`) | Yes (self) | — | — | Yes (manual/demo) | Yes |
| View Incidents | Own only | Assigned only | Notified only | All | All |
| Verify / Escalate / Close Incident | Cancel own pending | — | — | Yes | Yes |
| View Available Ambulances & Recommend | — | Own unit | — | Yes | Yes |
| Confirm Ambulance Assignment | — | — | — | Yes | Yes |
| Update Ambulance Location & Status | — | Own unit only | — | Yes | Yes |
| View Hospitals & Declared Capabilities | Public summary | Assigned route | Own hospital | All | All |
| Update Hospital Readiness / Capacity | — | — | Own hospital | — | Yes |
| Send Hospital Notification | — | — | — | Yes | Yes |
| Acknowledge Hospital Notification | — | — | Own hospital | — | Yes |
| Analytics & Audit Logs | — | — | Own hospital stats | Operational analytics | Full Audit + System |
| User & Role Management | — | — | — | — | Yes |

---

## 4. Monorepo Component Architecture

```text
rescuenet-ai/
├── apps/
│   ├── mobile/                 # Expo Router (iOS-first + Android)
│   └── web/                    # Next.js 15 App Router + Tailwind + shadcn/ui
├── services/
│   ├── api/                    # Python FastAPI REST + WebSocket server
│   └── ai-engine/              # Python ML training, evaluation & inference package
├── packages/
│   ├── shared-types/           # Domain & OpenAPI-derived TypeScript types
│   ├── validation/             # Zod schemas aligned with FastAPI Pydantic models
│   └── api-client/             # Typed fetch + WS client with Idempotency-Key support
├── supabase/
│   ├── migrations/             # Ordered PostgreSQL SQL migrations + RLS policies
│   └── seed/                   # Demo Mode SQL/Python seed data (SIMULATED labelled)
├── docs/                       # Architecture, AI, Security, Testing, Demo docs
├── tests/                      # Cross-service integration & E2E scenario tests
└── scripts/                    # OpenAPI export, demo runner, verification scripts
```

---

## 5. Development Roadmap & 4-Member Parallel Split

| Phase | Owner Focus | Key Deliverables |
|---|---|---|
| **1. Research** | All | `REPOSITORY_RESEARCH.md`, `FEATURE_MAPPING.md` |
| **2. Architecture** | Architect / All | Diagrams, ER schema, OpenAPI contract, shared packages |
| **3. Design System** | UI/UX + Mobile + Web | Color/type tokens, reusable Web & RN UI components |
| **4. Backend & DB** | Backend & Web Dev | Migrations, RLS, FastAPI routers, RBAC, WS, Audit |
| **5. AI Engine** | AI/ML Engineer | Dataset provenance, preprocessing, RF/XGB/CNN-GRU, eval |
| **6. Mobile App** | Mobile Dev | 22 screens, sensors, GPS, countdown, SOS, offline queue |
| **7. Web Platform** | Backend & Web + Product | Landing, EOC, Ambulance, Hospital, Admin, Maps, Analytics |
| **8. Integration** | Integration & Product | OSRM routing, Realtime sync, Mobile+Web+AI+DB wiring |
| **9. QA & E2E** | QA + All | Unit, integration, AuthZ/RLS, and full Demo Mode E2E tests |
| **10. Delivery** | DevOps + Product | Env configs, deploy guides, demo seed, pitch & final check |
