import os
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

# Ensure isolated test SQLite DB before importing app modules
TEST_DB = Path(__file__).parent / "test_rescuenet.db"
if TEST_DB.exists():
    TEST_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{TEST_DB.as_posix()}"
os.environ["DEMO_MODE"] = "true"
os.environ["OSRM_BASE_URL"] = "http://127.0.0.1:9"  # force fallback deterministically in offline tests

from app.core.config import get_settings  # noqa: E402
get_settings.cache_clear()

from app.core.rate_limit import auth_rate_limiter, sos_rate_limiter  # noqa: E402
from app.db.seed import seed_demo_data  # noqa: E402
from app.db.session import AsyncSessionLocal, Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest_asyncio.fixture(autouse=True)
async def setup_db():
    auth_rate_limiter.reset()
    sos_rate_limiter.reset()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as db:
        await seed_demo_data(db)
    yield
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def _login(client: AsyncClient, email: str, password: str = "DemoPass123!") -> str:
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def _crash_samples() -> list[dict]:
    samples = []
    for i in range(60):
        is_peak = 25 <= i <= 29
        samples.append(
            {
                "t_ms": float(i * 50),
                "accel_x": 28.0 if is_peak else 0.4,
                "accel_y": -14.0 if is_peak else 0.2,
                "accel_z": 9.81 + (18.0 if is_peak else 0.1),
                "gyro_x": 3.2 if is_peak else 0.05,
                "gyro_y": 2.4 if is_peak else 0.03,
                "gyro_z": -1.8 if is_peak else 0.02,
                "speed_mps": 2.0 if i > 30 else 16.0,
            }
        )
    return samples


@pytest.mark.asyncio
async def test_health_and_auth_rbac_matrix():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        h = await client.get("/health")
        assert h.status_code == 200
        assert h.json()["demo_mode"] is True

        # Unauthenticated rejected
        unauth = await client.get("/api/v1/incidents")
        assert unauth.status_code == 401

        citizen_token = await _login(client, "citizen@demo.rescuenet.example.com")
        # Citizen cannot access admin audit logs or ambulance recommendations
        assert (
            await client.get(
                "/api/v1/admin/audit-logs",
                headers={"Authorization": f"Bearer {citizen_token}"},
            )
        ).status_code == 403
        assert (
            await client.get(
                "/api/v1/ambulances",
                headers={"Authorization": f"Bearer {citizen_token}"},
            )
        ).status_code == 403


@pytest.mark.asyncio
async def test_end_to_end_emergency_coordination_and_idempotency():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        citizen_tok = await _login(client, "citizen@demo.rescuenet.example.com")
        coord_tok = await _login(client, "coordinator@demo.rescuenet.example.com")
        op_tok = await _login(client, "operator@demo.rescuenet.example.com")
        hosp_tok = await _login(client, "hospital@demo.rescuenet.example.com")
        admin_tok = await _login(client, "admin@demo.rescuenet.example.com")

        # 1. AI detect
        ai_resp = await client.post(
            "/api/v1/ai/detect",
            headers={"Authorization": f"Bearer {citizen_tok}"},
            json={"samples": _crash_samples(), "sampling_hz": 20.0, "is_simulated": True},
        )
        assert ai_resp.status_code == 200, ai_resp.text
        ai_data = ai_resp.json()
        assert ai_data["peak_linear_accel_mss"] >= 24.0
        assert ai_data["impact_gate_passed"] is True

        # 2. Idempotent incident creation
        idem_key = "demo-rural-moto-001"
        inc_payload = {
            "detection_source": "demo_simulation",
            "severity": "critical",
            "latitude": 37.4685,
            "longitude": -122.1920,
            "location_accuracy_m": 6.0,
            "location_label": "[SIMULATED] Skyline Blvd Rural Curve",
            "description": "Simulated motorcycle collision scenario",
            "is_simulated": True,
            "samples": _crash_samples(),
        }
        inc1 = await client.post(
            "/api/v1/incidents",
            headers={"Authorization": f"Bearer {citizen_tok}", "Idempotency-Key": idem_key},
            json=inc_payload,
        )
        assert inc1.status_code == 201, inc1.text
        inc2 = await client.post(
            "/api/v1/incidents",
            headers={"Authorization": f"Bearer {citizen_tok}", "Idempotency-Key": idem_key},
            json=inc_payload,
        )
        assert inc2.status_code == 201
        assert inc1.json()["id"] == inc2.json()["id"]
        inc_id = inc1.json()["id"]

        # Verify demo SMS notification was suppressed safely
        notif_hist = await client.get(
            f"/api/v1/notifications/history?incident_id={inc_id}",
            headers={"Authorization": f"Bearer {coord_tok}"},
        )
        assert notif_hist.status_code == 200
        assert len(notif_hist.json()) >= 1
        assert notif_hist.json()[0]["status"] == "suppressed_demo"

        # 3. Ambulance recommendation (with fallback label) + coordinator assignment
        rec_resp = await client.get(
            f"/api/v1/ambulances/recommend?incident_id={inc_id}",
            headers={"Authorization": f"Bearer {coord_tok}"},
        )
        assert rec_resp.status_code == 200
        recs = rec_resp.json()
        assert len(recs) >= 1
        assert recs[0]["is_estimate"] is True
        assert recs[0]["routing_source"] == "straight_line_fallback"
        amb_id = recs[0]["ambulance"]["id"]

        assign_resp = await client.post(
            "/api/v1/ambulances/assign",
            headers={"Authorization": f"Bearer {coord_tok}", "Idempotency-Key": "assign-001"},
            json={
                "incident_id": inc_id,
                "ambulance_id": amb_id,
                "routing_source": recs[0]["routing_source"],
                "estimated_distance_km": recs[0]["estimated_distance_km"],
                "estimated_eta_minutes": recs[0]["estimated_eta_minutes"],
            },
        )
        assert assign_resp.status_code == 201, assign_resp.text

        # Operator updates own ambulance status, but cannot update another ambulance
        for next_stat in ["en_route", "arrived_at_incident", "transporting"]:
            up = await client.patch(
                f"/api/v1/ambulances/{amb_id}/status",
                headers={"Authorization": f"Bearer {op_tok}"},
                json={"status": next_stat, "incident_id": inc_id},
            )
            assert up.status_code == 200
        other_op = await client.patch(
            "/api/v1/ambulances/22222222-2222-4222-8222-222222222202/status",
            headers={"Authorization": f"Bearer {op_tok}"},
            json={"status": "unavailable"},
        )
        assert other_op.status_code == 403

        # 4. Hospital recommendation checks Unknown capacity + notify + hospital ack
        hosp_rec = await client.get(
            f"/api/v1/hospitals/recommend?incident_id={inc_id}&required_capability=Trauma",
            headers={"Authorization": f"Bearer {coord_tok}"},
        )
        assert hosp_rec.status_code == 200
        h_list = hosp_rec.json()
        not_conn = [h for h in h_list if h["hospital"]["integration_status"] == "not_connected"]
        assert len(not_conn) == 1
        assert "Unknown" in not_conn[0]["hospital"]["display_capacity_label"]

        target_hosp_id = "11111111-1111-4111-8111-111111111101"
        hn_resp = await client.post(
            "/api/v1/hospitals/notify",
            headers={"Authorization": f"Bearer {coord_tok}", "Idempotency-Key": "hnot-001"},
            json={"incident_id": inc_id, "hospital_id": target_hosp_id, "estimated_arrival_minutes": 8},
        )
        assert hn_resp.status_code == 201
        hn_id = hn_resp.json()["id"]

        ack_resp = await client.post(
            f"/api/v1/hospitals/notifications/{hn_id}/ack",
            headers={"Authorization": f"Bearer {hosp_tok}"},
            json={"readiness_notes": "Trauma Bay 2 cleared (SIMULATED)."},
        )
        assert ack_resp.status_code == 200
        assert ack_resp.json()["status"] == "acknowledged"

        # 5. Complete incident & verify timeline + audit + analytics
        done = await client.patch(
            f"/api/v1/ambulances/{amb_id}/status",
            headers={"Authorization": f"Bearer {op_tok}"},
            json={"status": "completed", "incident_id": inc_id},
        )
        assert done.status_code == 200

        detail = await client.get(
            f"/api/v1/incidents/{inc_id}",
            headers={"Authorization": f"Bearer {coord_tok}"},
        )
        assert detail.status_code == 200
        assert detail.json()["incident"]["status"] == "completed"
        assert len(detail.json()["timeline"]) >= 4

        audit = await client.get(
            "/api/v1/admin/audit-logs",
            headers={"Authorization": f"Bearer {admin_tok}"},
        )
        assert audit.status_code == 200
        assert len(audit.json()) >= 4

        analytics = await client.get(
            "/api/v1/analytics/overview",
            headers={"Authorization": f"Bearer {coord_tok}"},
        )
        assert analytics.status_code == 200
        assert analytics.json()["incidents"]["simulated_count"] >= 1
