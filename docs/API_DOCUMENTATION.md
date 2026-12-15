# RescueNet AI — API Documentation & Contracts

> **Phase 2 Deliverable** | FastAPI REST + WebSocket API Specification (`/api/v1`)  
> All TypeScript types in `packages/shared-types` and client methods in `packages/api-client` stay synchronized with FastAPI's generated OpenAPI 3.1 schema (`/openapi.json`).

---

## 1. Conventions

- **Base Path:** `/api/v1`
- **Authentication:** `Authorization: Bearer <jwt_access_token>`
- **Idempotency:** Critical state-creating endpoints (`POST /incidents`, `POST /ambulances/assign`, `POST /hospitals/notify`) accept `Idempotency-Key` header (stored/checked to prevent duplicate creation on network retry).
- **Error Shape:**
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Human-readable explanation",
      "details": {}
    }
  }
  ```

---

## 2. Endpoint Modules

### Auth (`/api/v1/auth`)
| Method | Path | Roles | Description |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Register new citizen (or admin-provisioned demo role) |
| `POST` | `/auth/login` | Public | Authenticate & issue JWT access + refresh tokens |
| `POST` | `/auth/logout` | Authenticated | Revoke/clear session & log audit event |
| `POST` | `/auth/refresh` | Public (refresh token) | Refresh JWT access token |
| `GET` | `/auth/me` | Authenticated | Return current user profile, role, hospital/ambulance link |
| `PATCH` | `/auth/profile` | Authenticated | Update own profile, medical notes, emergency contacts |

### Incidents (`/api/v1/incidents`)
| Method | Path | Roles | Description |
|---|---|---|---|
| `POST` | `/incidents` | Citizen, Coordinator, Admin | Create incident (from confirmed AI detection, manual SOS, or Demo Mode) |
| `GET` | `/incidents` | Authenticated (scoped by RBAC) | List incidents filtered by `status`, `is_simulated`, `search` |
| `GET` | `/incidents/{id}` | Scoped by RBAC | Full incident detail: evidence, AI prediction, assignment, hospital ack, timeline |
| `PATCH` | `/incidents/{id}/status` | Coordinator, Operator (scoped), Citizen (cancel own), Admin | Transition status with audit + persisted timeline event |
| `GET` | `/incidents/{id}/timeline` | Scoped by RBAC | Ordered `incident_timeline` entries |

### AI Engine (`/api/v1/ai`)
| Method | Path | Roles | Description |
|---|---|---|---|
| `POST` | `/ai/detect` | Citizen, Coordinator, Admin | Run validated preprocessing + ML inference on 60-sample sensor window |
| `POST` | `/ai/evaluate-incident/{id}` | Coordinator, Admin | Re-evaluate stored sensor evidence & return feature breakdown |
| `GET` | `/ai/health` | Authenticated | Active model name/version, training provenance, synthetic disclaimer |
| `POST` | `/ai/summary/{id}` | Coordinator, Hospital, Admin | Evidence-grounded deterministic summary (no ungrounded medical diagnosis) |

### Ambulances & Routing (`/api/v1/ambulances`)
| Method | Path | Roles | Description |
|---|---|---|---|
| `GET` | `/ambulances` | Operator (own), Coordinator, Admin | List ambulances with live/demo positions & status |
| `GET` | `/ambulances/available` | Coordinator, Admin | List `available` ambulances |
| `GET` | `/ambulances/recommend` | Coordinator, Admin | Compute OSRM road route + ETA (with labelled Haversine fallback) — **recommendation only** |
| `POST` | `/ambulances/assign` | Coordinator, Admin | Explicitly confirm & assign ambulance to incident |
| `PATCH` | `/ambulances/{id}/status` | Operator (own), Coordinator, Admin | Update operational status (`available`, `en_route`, `arrived_at_incident`, `transporting`, `completed`, `unavailable`) |
| `PATCH` | `/ambulances/{id}/location` | Operator (own), Coordinator, Admin | Update GPS coordinates + broadcast WS update |

### Hospitals (`/api/v1/hospitals`)
| Method | Path | Roles | Description |
|---|---|---|---|
| `GET` | `/hospitals` | Authenticated | List hospitals with `integration_status` and capacity freshness |
| `GET` | `/hospitals/recommend` | Coordinator, Admin | Rank hospitals by OSRM ETA, trauma capabilities, and verified availability |
| `GET` | `/hospitals/{id}/capabilities` | Authenticated | Declared departments, specialists, equipment |
| `POST` | `/hospitals/notify` | Coordinator, Admin | Send incoming incident alert to selected hospital |
| `POST` | `/hospitals/notifications/{notif_id}/ack` | Hospital Staff (own), Admin | Acknowledge incoming notification + update readiness notes |
| `PATCH` | `/hospitals/{id}/readiness` | Hospital Staff (own), Admin | Update timestamped ER/ICU availability & status |

### Notifications, Analytics & Admin (`/api/v1/notifications`, `/analytics`, `/admin`)
| Method | Path | Roles | Description |
|---|---|---|---|
| `POST` | `/notifications/register-device` | Authenticated | Register Expo/FCM push token & device sensor metadata |
| `POST` | `/notifications/send` | Coordinator, Admin | Dispatch/queue notification (suppressed in Demo Mode) |
| `GET` | `/notifications/history` | Scoped by RBAC | Notification delivery log (`incident_id` filter) |
| `POST` | `/notifications/{id}/retry` | Coordinator, Admin | Retry failed notification |
| `GET` | `/analytics/overview` | Coordinator, Hospital, Admin | Measured + simulated operational metrics (strictly labelled) |
| `GET` | `/admin/audit-logs` | Admin | Paginated `audit_logs` |
| `GET` | `/admin/users` / `PATCH /admin/users/{id}/role` | Admin | User & role administration |

### Realtime WebSocket (`/ws/events`)
- Authenticates via `?token=<jwt>`.
- Persists all database state & `incident_timeline` rows **before** broadcasting.
- Events: `incident.created`, `incident.updated`, `ambulance.assigned`, `ambulance.status_updated`, `ambulance.location_updated`, `hospital.notified`, `hospital.acknowledged`, `notification.updated`.
