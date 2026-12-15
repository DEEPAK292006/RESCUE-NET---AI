"""Cross-service E2E tests: Demo scenario, OSRM routing, WebSocket realtime, and SQL RLS checks."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services" / "api"))
sys.path.insert(0, str(ROOT / "services" / "ai-engine" / "src"))

E2E_DB = Path(__file__).parent / "e2e_test.db"
if E2E_DB.exists():
    E2E_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{E2E_DB.as_posix()}"
os.environ["DEMO_MODE"] = "true"

from app.core.config import get_settings  # noqa: E402

get_settings.cache_clear()

from app.main import app  # noqa: E402
from app.services.routing import compute_route_estimate  # noqa: E402


@pytest.mark.asyncio
async def test_osrm_success_and_fallback_behavior():
    mock_client = AsyncMock(spec=httpx.AsyncClient)
    mock_client.get.return_value = httpx.Response(
        200,
        json={
            "routes": [
                {
                    "distance": 4250.0,
                    "duration": 360.0,
                    "geometry": {"type": "LineString", "coordinates": [[-122.175, 37.472], [-122.192, 37.4685]]},
                }
            ]
        },
    )
    ok_route = await compute_route_estimate(37.472, -122.175, 37.4685, -122.192, client=mock_client)
    assert ok_route.routing_source == "osrm"
    assert ok_route.distance_km == 4.25
    assert ok_route.eta_minutes == 6
    assert ok_route.geometry is not None

    fail_client = AsyncMock(spec=httpx.AsyncClient)
    fail_client.get.side_effect = httpx.ConnectError("OSRM unreachable")
    fb_route = await compute_route_estimate(37.472, -122.175, 37.4685, -122.192, client=fail_client)
    assert fb_route.routing_source == "straight_line_fallback"
    assert fb_route.geometry is None
    assert fb_route.distance_km > 0


def test_websocket_realtime_receives_persisted_incident():
    with TestClient(app) as client:
        coord_login = client.post(
            "/api/v1/auth/login",
            json={"email": "coordinator@demo.rescuenet.example.com", "password": "DemoPass123!"},
        )
        assert coord_login.status_code == 200
        coord_tok = coord_login.json()["access_token"]

        cit_login = client.post(
            "/api/v1/auth/login",
            json={"email": "citizen@demo.rescuenet.example.com", "password": "DemoPass123!"},
        )
        cit_tok = cit_login.json()["access_token"]

        with client.websocket_connect(f"/ws/events?token={coord_tok}") as ws:
            ws.send_text("ping")
            assert ws.receive_json()["event_type"] == "pong"

            create_resp = client.post(
                "/api/v1/incidents",
                headers={"Authorization": f"Bearer {cit_tok}", "Idempotency-Key": "ws-e2e-001"},
                json={
                    "detection_source": "demo_simulation",
                    "severity": "high",
                    "latitude": 37.4685,
                    "longitude": -122.192,
                    "location_label": "[SIMULATED] WS E2E Test",
                    "is_simulated": True,
                },
            )
            assert create_resp.status_code == 201
            evt = ws.receive_json()
            assert evt["event_type"] == "incident.created"
            assert evt["incident_id"] == create_resp.json()["id"]
            assert evt["is_simulated"] is True


def test_supabase_migrations_and_rls_present():
    schema_sql = (ROOT / "supabase" / "migrations" / "0001_initial_schema.sql").read_text(encoding="utf-8")
    rls_sql = (ROOT / "supabase" / "migrations" / "0002_rls_policies.sql").read_text(encoding="utf-8")
    for table in [
        "profiles",
        "emergency_contacts",
        "vehicles",
        "device_registrations",
        "incidents",
        "sensor_events",
        "ai_predictions",
        "ambulances",
        "ambulance_operators",
        "ambulance_assignments",
        "hospitals",
        "hospital_capabilities",
        "hospital_notifications",
        "emergency_notifications",
        "incident_timeline",
        "audit_logs",
    ]:
        assert f"CREATE TABLE IF NOT EXISTS {table}" in schema_sql
        assert f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY" in rls_sql
