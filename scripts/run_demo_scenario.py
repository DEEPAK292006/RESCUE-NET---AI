"""Run the complete 15-step RescueNet AI Demo Mode Scenario (in-process ASGI or live URL)."""

from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services" / "api"))
sys.path.insert(0, str(ROOT / "services" / "ai-engine" / "src"))

os.environ.setdefault("DATABASE_URL", f"sqlite+aiosqlite:///{(ROOT / 'rescuenet_demo.db').as_posix()}")
os.environ.setdefault("DEMO_MODE", "true")

from app.db.seed import seed_demo_data  # noqa: E402
from app.db.session import AsyncSessionLocal, Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402


def _demo_motorcycle_samples() -> list[dict]:
    return [
        {
            "t_ms": float(i * 50),
            "accel_x": 32.5 - (i - 26) * 3.0 if 26 <= i <= 31 else 0.35,
            "accel_y": -19.2 if 26 <= i <= 31 else 0.18,
            "accel_z": 9.81 + (22.0 if 26 <= i <= 31 else 0.08),
            "gyro_x": 3.8 if 26 <= i <= 31 else 0.04,
            "gyro_y": 2.6 if 26 <= i <= 31 else 0.03,
            "gyro_z": -2.2 if 26 <= i <= 31 else 0.02,
            "speed_mps": 17.5 if i < 26 else max(0.0, 17.5 - (i - 26) * 2.8),
        }
        for i in range(60)
    ]


async def run_scenario() -> dict:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as db:
        await seed_demo_data(db)

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://demo") as client:

        async def login(email: str) -> str:
            r = await client.post("/api/v1/auth/login", json={"email": email, "password": "DemoPass123!"})
            r.raise_for_status()
            return r.json()["access_token"]

        citizen_tok = await login("citizen@demo.rescuenet.example.com")
        coord_tok = await login("coordinator@demo.rescuenet.example.com")
        op_tok = await login("operator@demo.rescuenet.example.com")
        hosp_tok = await login("hospital@demo.rescuenet.example.com")

        samples = _demo_motorcycle_samples()
        ai_res = (
            await client.post(
                "/api/v1/ai/detect",
                headers={"Authorization": f"Bearer {citizen_tok}"},
                json={"samples": samples, "sampling_hz": 20.0, "is_simulated": True},
            )
        ).json()

        inc_res = (
            await client.post(
                "/api/v1/incidents",
                headers={"Authorization": f"Bearer {citizen_tok}", "Idempotency-Key": "demo-scenario-001"},
                json={
                    "detection_source": "demo_simulation",
                    "severity": "critical",
                    "latitude": 37.4685,
                    "longitude": -122.1920,
                    "location_accuracy_m": 6.0,
                    "location_label": "[SIMULATED] Skyline Blvd Rural Curve",
                    "description": "Demo Mode: rural motorcycle impact with no user cancellation after 10 s.",
                    "is_simulated": True,
                    "samples": samples,
                },
            )
        ).json()
        inc_id = inc_res["id"]

        amb_recs = (
            await client.get(
                f"/api/v1/ambulances/recommend?incident_id={inc_id}",
                headers={"Authorization": f"Bearer {coord_tok}"},
            )
        ).json()
        best_amb = amb_recs[0]

        assign_res = (
            await client.post(
                "/api/v1/ambulances/assign",
                headers={"Authorization": f"Bearer {coord_tok}", "Idempotency-Key": "demo-assign-001"},
                json={
                    "incident_id": inc_id,
                    "ambulance_id": best_amb["ambulance"]["id"],
                    "routing_source": best_amb["routing_source"],
                    "estimated_distance_km": best_amb["estimated_distance_km"],
                    "estimated_eta_minutes": best_amb["estimated_eta_minutes"],
                },
            )
        ).json()

        for st in ("en_route", "arrived_at_incident", "transporting"):
            await client.patch(
                f"/api/v1/ambulances/{best_amb['ambulance']['id']}/status",
                headers={"Authorization": f"Bearer {op_tok}"},
                json={"status": st, "incident_id": inc_id},
            )

        hosp_recs = (
            await client.get(
                f"/api/v1/hospitals/recommend?incident_id={inc_id}&required_capability=Trauma",
                headers={"Authorization": f"Bearer {coord_tok}"},
            )
        ).json()
        target_hosp = hosp_recs[0]

        hosp_notif = (
            await client.post(
                "/api/v1/hospitals/notify",
                headers={"Authorization": f"Bearer {coord_tok}", "Idempotency-Key": "demo-hnot-001"},
                json={
                    "incident_id": inc_id,
                    "hospital_id": target_hosp["hospital"]["id"],
                    "estimated_arrival_minutes": target_hosp["estimated_eta_minutes"],
                    "readiness_notes": "Simulated rural motorcycle crash victim incoming.",
                },
            )
        ).json()

        await client.post(
            f"/api/v1/hospitals/notifications/{hosp_notif['id']}/ack",
            headers={"Authorization": f"Bearer {hosp_tok}"},
            json={"readiness_notes": "SIMULATED Trauma Bay 1 ready."},
        )

        await client.patch(
            f"/api/v1/ambulances/{best_amb['ambulance']['id']}/status",
            headers={"Authorization": f"Bearer {op_tok}"},
            json={"status": "completed", "incident_id": inc_id},
        )

        detail = (
            await client.get(
                f"/api/v1/incidents/{inc_id}",
                headers={"Authorization": f"Bearer {coord_tok}"},
            )
        ).json()

        return {
            "incident_id": inc_id,
            "final_status": detail["incident"]["status"],
            "ai_prediction": ai_res["predicted_class"],
            "confidence": ai_res["confidence_score"],
            "assigned_unit": assign_res["ambulance"]["unit_code"],
            "routing_source": assign_res["routing_source"],
            "hospital_notified": target_hosp["hospital"]["name"],
            "hospital_ack_status": detail["hospital_notifications"][0]["status"],
            "timeline_events": len(detail["timeline"]),
        }


if __name__ == "__main__":
    summary = asyncio.run(run_scenario())
    print(json.dumps(summary, indent=2))
