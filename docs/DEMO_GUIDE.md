# RescueNet AI — Demo Guide (Safe Simulated Scenario)

> **Safety Notice:** Demo Mode executes the entire crash-to-hospital workflow using `is_simulated = true` records. **Zero** real emergency services, ambulances, hospitals, or SMS gateways are contacted.

---

## 1. Demo Accounts (Password: `DemoPass123!`)

| Role | Email | Dashboard / App |
|---|---|---|
| Citizen / Rider | `citizen@demo.rescuenet.example.com` | Mobile App (`apps/mobile`) |
| EOC Coordinator | `coordinator@demo.rescuenet.example.com` | Web EOC (`/eoc`) |
| Ambulance Operator | `operator@demo.rescuenet.example.com` | Web Ambulance (`/ambulance`) |
| Hospital Staff | `hospital@demo.rescuenet.example.com` | Web Hospital (`/hospital`) |
| System Admin | `admin@demo.rescuenet.example.com` | Web Admin & Analytics (`/admin`) |

---

## 2. Automated One-Command Demo Scenario

With `.venv` active, run:

```powershell
python scripts/run_demo_scenario.py
```

This executes all 15 steps end-to-end against the FastAPI + AI Engine + SQLite database:
1. Generates the simulated rural motorcycle impact window (`37.4685, -122.1920`).
2. Evaluates the 60-sample window via the trained Random Forest model (`POST /api/v1/ai/detect`).
3. Simulates no user cancellation after the 10-second confirmation countdown and creates a `SIMULATED` incident with an `Idempotency-Key`.
4. Logs `suppressed_demo` for the emergency contact SMS notification.
5. Fetches ambulance recommendations (`SIM-AMB-01`, `SIM-AMB-02`) with OSRM / fallback estimates.
6. Coordinator confirms assignment of `SIM-AMB-01`.
7. Operator progresses status (`en_route` -> `arrived_at_incident` -> `transporting`).
8. Coordinator fetches trauma-aware hospital recommendations (verifying `[SIMULATED] St. Jude Community Hospital` displays `Unknown / Not connected`) and notifies `[SIMULATED] Valley Regional Trauma Center`.
9. Hospital staff acknowledges the incoming alert.
10. Operator completes transport and incident closes with full `incident_timeline` and `audit_logs`.

---

## 3. Interactive UI Demo Walkthrough

1. Start Backend (`uvicorn app.main:app --port 8000` in `services/api`) and Web (`npm run dev:web`).
2. Open `http://localhost:3000` to view the landing page, then click **Operations Login**.
3. Sign in with **EOC Coordinator** (one-click Demo button) and click **Trigger Simulated Crash** (or run from Mobile `Sensors -> Simulate Rural Motorcycle Impact (DEMO)`).
4. In EOC, inspect AI Evidence, click **Confirm Assignment** on `SIM-AMB-01`, and **Notify Hospital** on `[SIMULATED] Valley Regional Trauma Center`.
5. Switch to **Hospital Portal** (`/hospital`) to acknowledge readiness, and **Ambulance Unit** (`/ambulance`) to mark `completed`.
6. Review live metrics and audit trail in **Admin & Analytics** (`/admin`).
