import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleApiRequest } from "../netlify/functions/api";
import { resetMemoryStoreForTests } from "../netlify/functions/store";

async function callApi(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    idempotencyKey?: string;
  } = {},
) {
  const headers = new Headers();
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (options.token) headers.set("Authorization", `Bearer ${options.token}`);
  if (options.idempotencyKey) headers.set("Idempotency-Key", options.idempotencyKey);

  const req = new Request(`https://rescuenet.netlify.app${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handleApiRequest(req);
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

async function loginAs(email: string): Promise<string> {
  const res = await callApi("/api/v1/auth/login", {
    method: "POST",
    body: { email, password: "DemoPass123!" },
  });
  expect(res.status).toBe(200);
  return String(res.data.access_token);
}

describe("RescueNet AI Netlify Functions API", () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    process.env.DEMO_MODE = "true";
    resetMemoryStoreForTests();
    // Stub OSRM to exercise straight-line fallback deterministically without external network
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("Offline test environment")),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports healthy status with loaded Random Forest artifact", async () => {
    const res = await callApi("/health");
    expect(res.status).toBe(200);
    expect(res.data.status).toBe("ok");
    expect(res.data.database).toBe("in_memory_demo");
    expect(res.data.ai_artifact_loaded).toBe(true);
  });

  it("enforces authentication and role-based access control", async () => {
    const unauth = await callApi("/api/v1/incidents");
    expect(unauth.status).toBe(401);

    const citizenToken = await loginAs("citizen@demo.rescuenet.example.com");
    const forbiddenUsers = await callApi("/api/v1/admin/users", { token: citizenToken });
    expect(forbiddenUsers.status).toBe(403);

    const forbiddenRecommend = await callApi(
      "/api/v1/ambulances/recommend?incident_id=00000000-0000-0000-0000-000000000000",
      { token: citizenToken },
    );
    expect(forbiddenRecommend.status).toBe(403);
  });

  it("runs exported RF inference with stationary suppression and impact gate", async () => {
    const citizenToken = await loginAs("citizen@demo.rescuenet.example.com");

    const stationarySamples = Array.from({ length: 20 }, (_, i) => ({
      t_ms: i * 50,
      accel_x: 0.05,
      accel_y: 0.03,
      accel_z: 9.81,
      gyro_x: 0.01,
      gyro_y: 0.01,
      gyro_z: 0.01,
      speed_mps: 0.0,
    }));
    const statRes = await callApi("/api/v1/ai/detect", {
      method: "POST",
      token: citizenToken,
      body: { samples: stationarySamples, sampling_hz: 20 },
    });
    expect(statRes.status).toBe(200);
    expect(statRes.data.stationary_suppressed).toBe(true);
    expect(statRes.data.requires_confirmation).toBe(false);

    const crashSamples = Array.from({ length: 40 }, (_, i) => ({
      t_ms: i * 50,
      accel_x: i >= 14 && i <= 19 ? 42.0 : 1.5,
      accel_y: i >= 14 && i <= 19 ? -28.0 : 0.8,
      accel_z: i >= 14 && i <= 19 ? 36.0 : 9.81,
      gyro_x: i >= 14 && i <= 20 ? 5.2 : 0.1,
      gyro_y: i >= 14 && i <= 20 ? 4.4 : 0.1,
      gyro_z: i >= 14 && i <= 20 ? 6.1 : 0.1,
      speed_mps: i < 14 ? 22.0 : 1.5,
    }));
    const crashRes = await callApi("/api/v1/ai/detect", {
      method: "POST",
      token: citizenToken,
      body: { samples: crashSamples, sampling_hz: 20 },
    });
    expect(crashRes.status).toBe(200);
    expect(crashRes.data.predicted_class).toBe("possible_collision");
    expect(crashRes.data.impact_gate_passed).toBe(true);
    expect(crashRes.data.requires_confirmation).toBe(true);
    expect(String(crashRes.data.model_name)).toContain("random_forest");
  });

  it("supports the complete end-to-end simulated emergency workflow with idempotency", async () => {
    const citizenToken = await loginAs("citizen@demo.rescuenet.example.com");
    const coordToken = await loginAs("coordinator@demo.rescuenet.example.com");
    const operatorToken = await loginAs("operator@demo.rescuenet.example.com");
    const hospitalToken = await loginAs("hospital@demo.rescuenet.example.com");
    const adminToken = await loginAs("admin@demo.rescuenet.example.com");

    const crashSamples = Array.from({ length: 20 }, (_, i) => ({
      t_ms: i * 50,
      accel_x: i >= 8 && i <= 11 ? 38.0 : 1.0,
      accel_y: i >= 8 && i <= 11 ? -24.0 : 0.5,
      accel_z: i >= 8 && i <= 11 ? 30.0 : 9.81,
      gyro_x: i >= 8 && i <= 11 ? 4.5 : 0.1,
      gyro_y: 0.2,
      gyro_z: 0.2,
      speed_mps: i < 8 ? 18.0 : 2.0,
    }));

    const payload = {
      detection_source: "demo_simulation",
      severity: "critical",
      latitude: 37.461,
      longitude: -122.192,
      location_label: "[SIMULATED] Alpine Rural Rd",
      description: "Automated Netlify workflow test",
      is_simulated: true,
      samples: crashSamples,
      sampling_hz: 20,
    };

    const inc1 = await callApi("/api/v1/incidents", {
      method: "POST",
      token: citizenToken,
      body: payload,
      idempotencyKey: "idem-netlify-001",
    });
    const inc2 = await callApi("/api/v1/incidents", {
      method: "POST",
      token: citizenToken,
      body: payload,
      idempotencyKey: "idem-netlify-001",
    });
    expect(inc1.status).toBe(201);
    expect(inc2.status).toBe(201);
    expect(inc1.data.id).toBe(inc2.data.id);
    const incidentId = String(inc1.data.id);

    // Recommend & assign ambulance
    const recAmb = await callApi(`/api/v1/ambulances/recommend?incident_id=${incidentId}`, {
      token: coordToken,
    });
    expect(recAmb.status).toBe(200);
    const ambList = recAmb.data as unknown as Array<{
      ambulance: { id: string };
      routing_source: string;
      estimated_distance_km: number;
      estimated_eta_minutes: number;
    }>;
    expect(ambList.length).toBeGreaterThan(0);
    expect(ambList[0].routing_source).toBe("straight_line_fallback");

    const assignRes = await callApi("/api/v1/ambulances/assign", {
      method: "POST",
      token: coordToken,
      idempotencyKey: "idem-assign-001",
      body: {
        incident_id: incidentId,
        ambulance_id: "22222222-2222-4222-8222-222222222201",
        routing_source: ambList[0].routing_source,
        estimated_distance_km: ambList[0].estimated_distance_km,
        estimated_eta_minutes: ambList[0].estimated_eta_minutes,
      },
    });
    expect(assignRes.status).toBe(201);

    // Recommend hospitals & verify Unknown/Not connected labeling
    const recHosp = await callApi(`/api/v1/hospitals/recommend?incident_id=${incidentId}`, {
      token: coordToken,
    });
    expect(recHosp.status).toBe(200);
    const hospList = recHosp.data as unknown as Array<{
      hospital: { id: string; display_capacity_label: string };
      estimated_eta_minutes: number;
    }>;
    const stJude = hospList.find((h) => h.hospital.id === "11111111-1111-4111-8111-111111111102");
    expect(stJude?.hospital.display_capacity_label).toBe("Unknown / Not connected");

    const notifyRes = await callApi("/api/v1/hospitals/notify", {
      method: "POST",
      token: coordToken,
      idempotencyKey: "idem-hosp-001",
      body: {
        incident_id: incidentId,
        hospital_id: "11111111-1111-4111-8111-111111111101",
        estimated_arrival_minutes: 8,
        readiness_notes: "Trauma team staging Bay 1 [SIMULATED]",
      },
    });
    expect(notifyRes.status).toBe(201);
    const notifId = String(notifyRes.data.id);

    const ackRes = await callApi(`/api/v1/hospitals/notifications/${notifId}/ack`, {
      method: "POST",
      token: hospitalToken,
      body: { readiness_notes: "Ready for intake" },
    });
    expect(ackRes.status).toBe(200);
    expect(ackRes.data.status).toBe("acknowledged");

    // Operator progresses ambulance status to completed
    for (const status of ["en_route", "arrived_at_incident", "transporting", "completed"]) {
      const upd = await callApi("/api/v1/ambulances/22222222-2222-4222-8222-222222222201/status", {
        method: "PATCH",
        token: operatorToken,
        body: { status, incident_id: incidentId },
      });
      expect(upd.status).toBe(200);
    }

    const detail = await callApi(`/api/v1/incidents/${incidentId}`, { token: coordToken });
    expect(detail.status).toBe(200);
    expect((detail.data.incident as { status: string }).status).toBe("completed");
    expect((detail.data.timeline as unknown[]).length).toBeGreaterThanOrEqual(7);

    // Events polling, analytics, and audit logs
    const eventsRes = await callApi("/api/v1/events", { token: coordToken });
    expect(eventsRes.status).toBe(200);
    expect((eventsRes.data.events as unknown[]).length).toBeGreaterThan(0);

    const analyticsRes = await callApi("/api/v1/analytics/overview", { token: adminToken });
    expect(analyticsRes.status).toBe(200);
    expect((analyticsRes.data.incidents as { simulated_count: number }).simulated_count).toBe(1);

    const auditRes = await callApi("/api/v1/admin/audit-logs?limit=20", { token: adminToken });
    expect(auditRes.status).toBe(200);
    expect((auditRes.data as unknown[]).length).toBeGreaterThan(0);
  });
});
