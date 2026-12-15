# RescueNet AI — Security & Privacy Architecture

> **Phase 2 Deliverable** | Defense-in-depth security controls for auth, RBAC, RLS, secrets, rate limiting, idempotency, and auditability.

---

## 1. Threat Mitigations Derived from Phase 1 Research

During Phase 1 inspection, we identified concrete vulnerabilities in reference implementations (unauthenticated dispatch endpoints in Repo 5, bypassed driver ownership checks in Repo 4, and client-side-only Firestore assumptions). RescueNet AI addresses each at the architecture level:

1. **Mandatory Server-Side RBAC:** Every FastAPI endpoint enforces `Depends(require_roles(...))` plus resource-ownership checks (e.g., an Ambulance Operator can only update their own assigned unit; Hospital Staff can only acknowledge notifications targeting their `hospital_id`).
2. **PostgreSQL Row Level Security (RLS):** Verified SQL policies in `supabase/migrations/0002_rls_policies.sql` mirror API RBAC rules at the database layer.
3. **Secrets Isolation:** `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, and external SMS/FCM keys live exclusively on the server (`services/api/.env`). Neither `apps/web` (`NEXT_PUBLIC_*`) nor `apps/mobile` (`EXPO_PUBLIC_*`) ever receives privileged keys.
4. **Input Validation & Sanitization:** Strict Pydantic v2 models on FastAPI and Zod schemas in `packages/validation` enforce coordinate bounds (`[-90, 90]`, `[-180, 180]`), finite sensor arrays, enum constraints, and bounded string lengths.
5. **Idempotency Keys:** `POST /incidents`, `POST /ambulances/assign`, and `POST /hospitals/notify` check `Idempotency-Key` so offline mobile retries never spawn duplicate emergency dispatches.
6. **Rate Limiting:** Sliding-window in-memory / Redis-ready rate limiter on auth endpoints (`/auth/login`, `/auth/register`) and SOS/AI endpoints to prevent abuse while allowing burst emergency retries.
7. **Immutable Audit Trail:** Auth events, role changes, incident status changes, assignments, and hospital acknowledgments write structured records to `audit_logs`.
8. **Demo Mode Safety Boundary:** Simulated runs enforce `is_simulated = true` and disable external SMS/emergency calls at the service layer (`DEMO_MODE=true` or `incident.is_simulated=true`).
