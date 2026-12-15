import { z } from "zod";
import {
  ambulanceStatusSchema,
  assignAmbulanceSchema,
  createIncidentSchema,
  emergencyContactSchema,
  loginSchema,
  notifyHospitalSchema,
  registerSchema,
  sensorSampleSchema,
  userRoleSchema,
} from "@rescuenet/validation";
import type {
  AmbulanceRecommendation,
  HospitalCapacityStatus,
  Incident,
  IncidentStatus,
  UserProfile,
  UserRole,
} from "@rescuenet/shared-types";
import { evaluateSensorWindow, getAiHealth } from "./ai";
import { createAccessToken, createRefreshToken, hashPassword, verifyPassword, verifyToken } from "./auth";
import { computeRouteEstimate, rankHospitalsForIncident } from "./routing";
import { getStore, type RescueNetStore } from "./store";

class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

const incidentStatusValues = [
  "detected_pending_confirmation",
  "dismissed_safe",
  "active_sos",
  "eoc_verified",
  "ambulance_assigned",
  "en_route",
  "arrived",
  "transporting",
  "hospital_notified",
  "completed",
  "cancelled",
] as const;

const detectCrashBodySchema = z.object({
  samples: z.array(sensorSampleSchema).min(5).max(300),
  sampling_hz: z.number().finite().min(1).max(200).default(20),
  latitude: z.number().finite().min(-90).max(90).nullable().optional(),
  longitude: z.number().finite().min(-180).max(180).nullable().optional(),
  is_simulated: z.boolean().optional(),
});

const createIncidentBodySchema = createIncidentSchema.extend({
  sampling_hz: z.number().finite().min(1).max(200).default(20),
});

const assignBodySchema = assignAmbulanceSchema.partial({
  routing_source: true,
  estimated_distance_km: true,
  estimated_eta_minutes: true,
});

function corsHeaders(req?: Request): Record<string, string> {
  const origin = req?.headers.get("origin") || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key",
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin",
  };
}

function jsonResponse(body: unknown, status = 200, req?: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(req),
    },
  });
}

function normalizeRoutePath(pathname: string): string {
  let p = pathname.replace(/\/+$/, "") || "/";
  if (p.startsWith("/.netlify/functions/api")) {
    p = p.slice("/.netlify/functions/api".length) || "/health";
  }
  if (p === "" || p === "/") return "/health";
  if (p === "/health") return "/health";
  if (p.startsWith("/api/v1")) {
    p = p.slice("/api/v1".length) || "/";
  }
  return p.startsWith("/") ? p : `/${p}`;
}

async function parseJson<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "Invalid JSON request body");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(422, "Validation failed", parsed.error.flatten());
  }
  return parsed.data;
}

async function parseJsonLoose(req: Request): Promise<Record<string, unknown>> {
  try {
    const val = (await req.json()) as unknown;
    return typeof val === "object" && val !== null ? (val as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function requireAuth(req: Request, store: RescueNetStore): Promise<UserProfile> {
  const header = req.headers.get("authorization") || req.headers.get("Authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) {
    throw new HttpError(401, "Missing bearer token");
  }
  let sub: string;
  try {
    const decoded = await verifyToken(match[1], "access");
    sub = decoded.sub;
  } catch {
    throw new HttpError(401, "Invalid or expired token");
  }
  const user = await store.getProfileById(sub);
  if (!user || !user.is_active) {
    throw new HttpError(401, "User not found or inactive");
  }
  return user;
}

function requireRole(user: UserProfile, allowed: UserRole[]): void {
  if (!allowed.includes(user.role)) {
    throw new HttpError(403, `Role '${user.role}' is not authorized for this action`);
  }
}

async function ensureIncidentAccess(store: RescueNetStore, user: UserProfile, incident: Incident): Promise<void> {
  if (user.role === "emergency_coordinator" || user.role === "system_admin") return;
  if (user.role === "citizen" && incident.reporter_id === user.id) return;
  if (user.role === "ambulance_operator") {
    const ambId = await store.getOperatorAmbulanceId(user.id);
    if (ambId && (await store.hasOperatorAssignment(incident.id, ambId))) return;
  }
  if (user.role === "hospital_staff" && user.hospital_id) {
    if (await store.hasHospitalNotification(incident.id, user.hospital_id)) return;
  }
  throw new HttpError(403, "Not authorized to access this incident");
}

function expiresInSeconds(): number {
  return Number(process.env.JWT_ACCESS_TOKEN_EXPIRE_MINUTES || 60) * 60;
}

export async function handleApiRequest(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }

  const store = getStore();
  const url = new URL(req.url);
  const path = normalizeRoutePath(url.pathname);
  const method = req.method.toUpperCase();

  try {
    // Health
    if (method === "GET" && path === "/health") {
      const dbHealth = await store.health();
      const aiHealth = getAiHealth();
      return jsonResponse(
        {
          ...dbHealth,
          ai_artifact_loaded: aiHealth.artifact_loaded,
        },
        200,
        req,
      );
    }

    // Auth
    if (method === "POST" && path === "/auth/register") {
      const body = await parseJson(req, registerSchema);
      const existing = await store.getProfileByEmail(body.email);
      if (existing) throw new HttpError(409, "Email already registered");
      const user = await store.createProfile({
        email: body.email,
        password_hash: hashPassword(body.password),
        full_name: body.full_name,
        phone: body.phone ?? null,
        role: "citizen",
      });
      await store.recordAudit({
        actor_id: user.id,
        actor_role: user.role,
        action: "user.registered",
        resource_type: "profile",
        resource_id: user.id,
        after_state: { email: user.email, role: user.role },
      });
      return jsonResponse(
        {
          access_token: await createAccessToken(user),
          refresh_token: await createRefreshToken(user),
          token_type: "bearer",
          expires_in: expiresInSeconds(),
          user,
        },
        201,
        req,
      );
    }

    if (method === "POST" && path === "/auth/login") {
      const body = await parseJson(req, loginSchema);
      const userRecord = await store.getProfileByEmail(body.email);
      if (!userRecord || !verifyPassword(body.password, userRecord.password_hash)) {
        throw new HttpError(401, "Invalid email or password");
      }
      if (!userRecord.is_active) {
        throw new HttpError(403, "Account is disabled");
      }
      const { password_hash: _pw, ...user } = userRecord;
      await store.recordAudit({
        actor_id: user.id,
        actor_role: user.role,
        action: "user.login",
        resource_type: "profile",
        resource_id: user.id,
      });
      return jsonResponse(
        {
          access_token: await createAccessToken(user),
          refresh_token: await createRefreshToken(user),
          token_type: "bearer",
          expires_in: expiresInSeconds(),
          user,
        },
        200,
        req,
      );
    }

    if (method === "POST" && path === "/auth/logout") {
      const user = await requireAuth(req, store);
      await store.recordAudit({
        actor_id: user.id,
        actor_role: user.role,
        action: "user.logout",
        resource_type: "profile",
        resource_id: user.id,
      });
      return jsonResponse({ logged_out: true }, 200, req);
    }

    if (method === "POST" && path === "/auth/refresh") {
      const body = await parseJson(req, z.object({ refresh_token: z.string().min(10) }));
      let sub: string;
      try {
        sub = (await verifyToken(body.refresh_token, "refresh")).sub;
      } catch {
        throw new HttpError(401, "Invalid refresh token");
      }
      const user = await store.getProfileById(sub);
      if (!user || !user.is_active) throw new HttpError(401, "User unavailable");
      return jsonResponse(
        {
          access_token: await createAccessToken(user),
          refresh_token: await createRefreshToken(user),
          token_type: "bearer",
          expires_in: expiresInSeconds(),
          user,
        },
        200,
        req,
      );
    }

    if (method === "GET" && path === "/auth/me") {
      const user = await requireAuth(req, store);
      return jsonResponse(user, 200, req);
    }

    if (method === "PATCH" && path === "/auth/profile") {
      const user = await requireAuth(req, store);
      const body = await parseJson(
        req,
        z.object({
          full_name: z.string().min(2).max(120).optional(),
          phone: z.string().min(7).max(24).nullable().optional(),
          blood_type: z.string().max(8).nullable().optional(),
          medical_notes: z.string().max(1000).nullable().optional(),
        }),
      );
      const updated = await store.updateProfile(user.id, body);
      if (!updated) throw new HttpError(404, "User not found");
      await store.recordAudit({
        actor_id: user.id,
        actor_role: user.role,
        action: "profile.updated",
        resource_type: "profile",
        resource_id: user.id,
        after_state: { full_name: updated.full_name, phone: updated.phone, blood_type: updated.blood_type },
      });
      return jsonResponse(updated, 200, req);
    }

    if (method === "GET" && path === "/auth/emergency-contacts") {
      const user = await requireAuth(req, store);
      return jsonResponse(await store.listEmergencyContacts(user.id), 200, req);
    }

    if (method === "POST" && path === "/auth/emergency-contacts") {
      const user = await requireAuth(req, store);
      const body = await parseJson(req, emergencyContactSchema);
      const created = await store.addEmergencyContact(user.id, {
        name: body.name,
        phone: body.phone,
        relationship: body.relationship,
        priority_order: body.priority_order ?? 1,
      });
      return jsonResponse(created, 201, req);
    }

    const delContactMatch = /^\/auth\/emergency-contacts\/([^/]+)$/.exec(path);
    if (method === "DELETE" && delContactMatch) {
      const user = await requireAuth(req, store);
      const deleted = await store.deleteEmergencyContact(user.id, delContactMatch[1]);
      if (!deleted) throw new HttpError(404, "Contact not found");
      return jsonResponse({ deleted: true }, 200, req);
    }

    // AI
    if (method === "POST" && path === "/ai/detect") {
      const user = await requireAuth(req, store);
      requireRole(user, ["citizen", "emergency_coordinator", "system_admin"]);
      const body = await parseJson(req, detectCrashBodySchema);
      return jsonResponse(evaluateSensorWindow(body.samples, body.sampling_hz), 200, req);
    }

    if (method === "GET" && path === "/ai/health") {
      await requireAuth(req, store);
      return jsonResponse(getAiHealth(), 200, req);
    }

    const evalIncidentMatch = /^\/ai\/evaluate-incident\/([^/]+)$/.exec(path);
    if (method === "POST" && evalIncidentMatch) {
      const user = await requireAuth(req, store);
      requireRole(user, ["emergency_coordinator", "system_admin"]);
      const sensor = await store.getLatestSensorEventForIncident(evalIncidentMatch[1]);
      if (!sensor) throw new HttpError(404, "No recorded sensor evidence attached to this incident");
      return jsonResponse(evaluateSensorWindow(sensor.samples, sensor.sampling_hz), 200, req);
    }

    const aiSummaryMatch = /^\/ai\/summary\/([^/]+)$/.exec(path);
    if (method === "POST" && aiSummaryMatch) {
      const user = await requireAuth(req, store);
      requireRole(user, ["emergency_coordinator", "hospital_staff", "system_admin"]);
      const detail = await store.getIncidentDetail(aiSummaryMatch[1]);
      if (!detail) throw new HttpError(404, "Incident not found");
      const inc = detail.incident;
      const pred = detail.ai_predictions[0];
      const lines = [
        `Incident ${inc.id} (${inc.is_simulated ? "SIMULATED" : "LIVE"}): status=${inc.status}, severity=${inc.severity}.`,
        `Reported via ${inc.detection_source} at (${inc.latitude.toFixed(5)}, ${inc.longitude.toFixed(5)}).`,
      ];
      if (pred) {
        lines.push(
          `AI evidence: ${pred.predicted_class} (p=${pred.confidence_score.toFixed(2)}, gate=${pred.impact_gate_passed ? "passed" : "not passed"}) — ${pred.explanation_summary}`,
        );
      } else {
        lines.push("No sensor AI prediction attached (manual SOS or coordinator report).");
      }
      return jsonResponse(
        {
          incident_id: inc.id,
          summary: lines.join(" "),
          is_simulated: inc.is_simulated,
          disclaimer: "Deterministic evidence summary only. Does not provide medical diagnosis.",
        },
        200,
        req,
      );
    }

    // Incidents
    if (method === "POST" && path === "/incidents") {
      const user = await requireAuth(req, store);
      requireRole(user, ["citizen", "emergency_coordinator", "system_admin"]);
      const idempKey = req.headers.get("idempotency-key") || req.headers.get("Idempotency-Key");
      if (idempKey) {
        const cached = await store.getIdempotentResponse(idempKey, "POST:/incidents", user.id);
        if (cached) return jsonResponse(cached, 201, req);
      }
      const body = await parseJson(req, createIncidentBodySchema);
      const samplingHz = body.sampling_hz ?? 20;
      const aiResult =
        body.samples && body.samples.length > 0
          ? evaluateSensorWindow(body.samples, samplingHz)
          : null;
      const incident = await store.createIncident({
        reporter: user,
        idempotency_key: idempKey,
        severity: body.severity ?? "high",
        detection_source: body.detection_source,
        latitude: body.latitude,
        longitude: body.longitude,
        location_accuracy_m: body.location_accuracy_m ?? null,
        location_label: body.location_label ?? null,
        description: body.description ?? null,
        is_simulated: body.is_simulated ?? false,
        samples: body.samples,
        sampling_hz: samplingHz,
        ai_result: aiResult,
      });
      await store.recordAudit({
        actor_id: user.id,
        actor_role: user.role,
        action: "incident.created",
        resource_type: "incident",
        resource_id: incident.id,
        after_state: { status: incident.status, is_simulated: incident.is_simulated },
      });
      if (idempKey) {
        await store.storeIdempotentResponse({
          key: idempKey,
          endpoint: "POST:/incidents",
          actor_id: user.id,
          response_status: 201,
          response_body: incident as unknown as Record<string, unknown>,
        });
      }
      return jsonResponse(incident, 201, req);
    }

    if (method === "GET" && path === "/incidents") {
      const user = await requireAuth(req, store);
      const statusParam = url.searchParams.get("status") as IncidentStatus | null;
      const simParam = url.searchParams.get("is_simulated");
      const searchParam = url.searchParams.get("search") || undefined;
      const rows = await store.listIncidents(user, {
        status: statusParam ?? undefined,
        is_simulated: simParam === null ? undefined : simParam === "true",
        search: searchParam,
      });
      return jsonResponse(rows, 200, req);
    }

    const incDetailMatch = /^\/incidents\/([^/]+)$/.exec(path);
    if (method === "GET" && incDetailMatch) {
      const user = await requireAuth(req, store);
      const detail = await store.getIncidentDetail(incDetailMatch[1]);
      if (!detail) throw new HttpError(404, "Incident not found");
      await ensureIncidentAccess(store, user, detail.incident);
      return jsonResponse(detail, 200, req);
    }

    const incStatusMatch = /^\/incidents\/([^/]+)\/status$/.exec(path);
    if (method === "PATCH" && incStatusMatch) {
      const user = await requireAuth(req, store);
      const incident = await store.getIncidentById(incStatusMatch[1]);
      if (!incident) throw new HttpError(404, "Incident not found");

      const body = await parseJson(
        req,
        z.object({
          status: z.enum(incidentStatusValues),
          note: z.string().max(500).nullable().optional(),
        }),
      );

      if (user.role === "citizen") {
        if (incident.reporter_id !== user.id || !["dismissed_safe", "cancelled"].includes(body.status)) {
          throw new HttpError(403, "Citizens may only dismiss/cancel own pending incidents");
        }
      } else if (user.role === "hospital_staff") {
        throw new HttpError(403, "Hospital staff should acknowledge notifications instead");
      } else if (user.role === "ambulance_operator") {
        await ensureIncidentAccess(store, user, incident);
      }

      const oldStatus = incident.status;
      const updated = await store.updateIncidentStatus(incident.id, body.status, user, body.note);
      await store.recordAudit({
        actor_id: user.id,
        actor_role: user.role,
        action: "incident.status_updated",
        resource_type: "incident",
        resource_id: incident.id,
        before_state: { status: oldStatus },
        after_state: { status: body.status },
      });
      return jsonResponse(updated, 200, req);
    }

    // Ambulances
    if (method === "GET" && path === "/ambulances") {
      const user = await requireAuth(req, store);
      requireRole(user, ["ambulance_operator", "emergency_coordinator", "system_admin"]);
      if (user.role === "ambulance_operator") {
        const ambId = await store.getOperatorAmbulanceId(user.id);
        return jsonResponse(await store.listAmbulances(ambId), 200, req);
      }
      return jsonResponse(await store.listAmbulances(), 200, req);
    }

    if (method === "GET" && path === "/ambulances/available") {
      const user = await requireAuth(req, store);
      requireRole(user, ["emergency_coordinator", "system_admin"]);
      return jsonResponse(await store.listAvailableAmbulances(), 200, req);
    }

    if (method === "GET" && path === "/ambulances/recommend") {
      const user = await requireAuth(req, store);
      requireRole(user, ["emergency_coordinator", "system_admin"]);
      const incidentId = url.searchParams.get("incident_id");
      if (!incidentId) throw new HttpError(422, "incident_id query parameter is required");
      const incident = await store.getIncidentById(incidentId);
      if (!incident) throw new HttpError(404, "Incident not found");

      const available = await store.listAvailableAmbulances();
      const recs: AmbulanceRecommendation[] = [];
      for (const amb of available) {
        if (amb.current_latitude == null || amb.current_longitude == null) continue;
        const route = await computeRouteEstimate(
          amb.current_latitude,
          amb.current_longitude,
          incident.latitude,
          incident.longitude,
        );
        const notes = [`Unit type: ${amb.vehicle_type}`];
        if (route.routing_source === "straight_line_fallback") {
          notes.push("Routing API unavailable; straight-line fallback estimate used (no traffic data)");
        } else {
          notes.push("Road route & ETA estimated via OSRM (no live traffic)");
        }
        if (amb.is_simulated) notes.push("SIMULATED unit (Demo Mode)");
        recs.push({
          ambulance: amb,
          routing_source: route.routing_source,
          estimated_distance_km: route.distance_km,
          estimated_eta_minutes: route.eta_minutes,
          route_geometry: route.geometry,
          is_estimate: true,
          suitability_notes: notes,
        });
      }
      recs.sort((a, b) => a.estimated_eta_minutes - b.estimated_eta_minutes || a.estimated_distance_km - b.estimated_distance_km);
      return jsonResponse(recs, 200, req);
    }

    if (method === "POST" && path === "/ambulances/assign") {
      const user = await requireAuth(req, store);
      requireRole(user, ["emergency_coordinator", "system_admin"]);
      const idempKey = req.headers.get("idempotency-key") || req.headers.get("Idempotency-Key");
      if (idempKey) {
        const cached = await store.getIdempotentResponse(idempKey, "POST:/ambulances/assign", user.id);
        if (cached) return jsonResponse(cached, 201, req);
      }

      const body = await parseJson(req, assignBodySchema);
      const incident = await store.getIncidentById(body.incident_id);
      if (!incident) throw new HttpError(404, "Incident not found");
      const ambulance = await store.getAmbulanceById(body.ambulance_id);
      if (!ambulance) throw new HttpError(404, "Ambulance not found");
      if (ambulance.status !== "available") {
        throw new HttpError(409, `Ambulance is ${ambulance.status}, not available`);
      }

      const route = await computeRouteEstimate(
        ambulance.current_latitude ?? incident.latitude,
        ambulance.current_longitude ?? incident.longitude,
        incident.latitude,
        incident.longitude,
      );

      const assignment = await store.assignAmbulance({
        incident,
        ambulance,
        actor: user,
        routing_source: body.routing_source ?? route.routing_source,
        estimated_distance_km: body.estimated_distance_km ?? route.distance_km,
        estimated_eta_minutes: body.estimated_eta_minutes ?? route.eta_minutes,
        route_geometry: route.geometry,
      });

      await store.recordAudit({
        actor_id: user.id,
        actor_role: user.role,
        action: "ambulance.assigned",
        resource_type: "ambulance_assignment",
        resource_id: incident.id,
        after_state: { ambulance_id: ambulance.id, unit_code: ambulance.unit_code },
      });

      if (idempKey) {
        await store.storeIdempotentResponse({
          key: idempKey,
          endpoint: "POST:/ambulances/assign",
          actor_id: user.id,
          response_status: 201,
          response_body: assignment as unknown as Record<string, unknown>,
        });
      }
      return jsonResponse(assignment, 201, req);
    }

    const ambStatusMatch = /^\/ambulances\/([^/]+)\/status$/.exec(path);
    if (method === "PATCH" && ambStatusMatch) {
      const user = await requireAuth(req, store);
      requireRole(user, ["ambulance_operator", "emergency_coordinator", "system_admin"]);
      const ambulanceId = ambStatusMatch[1];
      const existing = await store.getAmbulanceById(ambulanceId);
      if (!existing) throw new HttpError(404, "Ambulance not found");
      if (user.role === "ambulance_operator") {
        const ownId = await store.getOperatorAmbulanceId(user.id);
        if (ownId !== ambulanceId) {
          throw new HttpError(403, "Operators may only update their own unit");
        }
      }
      const body = await parseJson(
        req,
        z.object({
          status: ambulanceStatusSchema,
          incident_id: z.string().uuid().nullable().optional(),
        }),
      );
      const res = await store.updateAmbulanceStatus(ambulanceId, body.status, user, body.incident_id);
      if (!res) throw new HttpError(404, "Ambulance not found");
      await store.recordAudit({
        actor_id: user.id,
        actor_role: user.role,
        action: "ambulance.status_updated",
        resource_type: "ambulance",
        resource_id: ambulanceId,
        before_state: { status: existing.status },
        after_state: { status: res.ambulance.status },
      });
      return jsonResponse(res.ambulance, 200, req);
    }

    const ambLocMatch = /^\/ambulances\/([^/]+)\/location$/.exec(path);
    if (method === "PATCH" && ambLocMatch) {
      const user = await requireAuth(req, store);
      requireRole(user, ["ambulance_operator", "emergency_coordinator", "system_admin"]);
      const ambulanceId = ambLocMatch[1];
      if (user.role === "ambulance_operator") {
        const ownId = await store.getOperatorAmbulanceId(user.id);
        if (ownId !== ambulanceId) {
          throw new HttpError(403, "Operators may only update their own unit");
        }
      }
      const body = await parseJson(
        req,
        z.object({
          latitude: z.number().finite().min(-90).max(90),
          longitude: z.number().finite().min(-180).max(180),
        }),
      );
      const updated = await store.updateAmbulanceLocation(ambulanceId, body.latitude, body.longitude);
      if (!updated) throw new HttpError(404, "Ambulance not found");
      return jsonResponse(updated, 200, req);
    }

    // Hospitals
    if (method === "GET" && path === "/hospitals") {
      await requireAuth(req, store);
      return jsonResponse(await store.listHospitals(), 200, req);
    }

    if (method === "GET" && path === "/hospitals/recommend") {
      const user = await requireAuth(req, store);
      requireRole(user, ["emergency_coordinator", "system_admin"]);
      const incidentId = url.searchParams.get("incident_id");
      if (!incidentId) throw new HttpError(422, "incident_id query parameter is required");
      const incident = await store.getIncidentById(incidentId);
      if (!incident) throw new HttpError(404, "Incident not found");
      const reqCap = url.searchParams.get("required_capability");
      const hospitals = await store.listHospitals();
      return jsonResponse(await rankHospitalsForIncident(incident, hospitals, reqCap), 200, req);
    }

    if (method === "GET" && path === "/hospitals/notifications") {
      const user = await requireAuth(req, store);
      requireRole(user, ["hospital_staff", "emergency_coordinator", "system_admin"]);
      const hospitalId = url.searchParams.get("hospital_id");
      return jsonResponse(await store.listHospitalNotifications(user, hospitalId), 200, req);
    }

    const hospCapsMatch = /^\/hospitals\/([^/]+)\/capabilities$/.exec(path);
    if (method === "GET" && hospCapsMatch) {
      await requireAuth(req, store);
      return jsonResponse(await store.listHospitalCapabilities(hospCapsMatch[1]), 200, req);
    }

    if (method === "POST" && path === "/hospitals/notify") {
      const user = await requireAuth(req, store);
      requireRole(user, ["emergency_coordinator", "system_admin"]);
      const idempKey = req.headers.get("idempotency-key") || req.headers.get("Idempotency-Key");
      if (idempKey) {
        const cached = await store.getIdempotentResponse(idempKey, "POST:/hospitals/notify", user.id);
        if (cached) return jsonResponse(cached, 201, req);
      }
      const body = await parseJson(req, notifyHospitalSchema);
      const incident = await store.getIncidentById(body.incident_id);
      if (!incident) throw new HttpError(404, "Incident not found");
      const hospital = await store.getHospitalById(body.hospital_id);
      if (!hospital) throw new HttpError(404, "Hospital not found");

      const notif = await store.notifyHospital({
        incident,
        hospital,
        actor: user,
        estimated_arrival_minutes: body.estimated_arrival_minutes ?? null,
        readiness_notes: body.readiness_notes ?? null,
      });
      await store.recordAudit({
        actor_id: user.id,
        actor_role: user.role,
        action: "hospital.notified",
        resource_type: "hospital_notification",
        resource_id: incident.id,
        after_state: { hospital_id: hospital.id, hospital_name: hospital.name },
      });
      if (idempKey) {
        await store.storeIdempotentResponse({
          key: idempKey,
          endpoint: "POST:/hospitals/notify",
          actor_id: user.id,
          response_status: 201,
          response_body: notif as unknown as Record<string, unknown>,
        });
      }
      return jsonResponse(notif, 201, req);
    }

    const hospAckMatch = /^\/hospitals\/notifications\/([^/]+)\/ack$/.exec(path);
    if (method === "POST" && hospAckMatch) {
      const user = await requireAuth(req, store);
      requireRole(user, ["hospital_staff", "system_admin"]);
      const existing = await store.getHospitalNotificationById(hospAckMatch[1]);
      if (!existing) throw new HttpError(404, "Notification not found");
      if (user.role === "hospital_staff" && user.hospital_id !== existing.hospital_id) {
        throw new HttpError(403, "Cannot acknowledge another hospital's notification");
      }
      const raw = await parseJsonLoose(req);
      const readinessNotes =
        typeof raw.readiness_notes === "string" ? raw.readiness_notes.slice(0, 500) : null;
      const acked = await store.acknowledgeHospitalNotification(existing.id, user, readinessNotes);
      if (!acked) throw new HttpError(404, "Notification not found");
      await store.recordAudit({
        actor_id: user.id,
        actor_role: user.role,
        action: "hospital.acknowledged",
        resource_type: "hospital_notification",
        resource_id: acked.id,
        after_state: { status: "acknowledged", readiness_notes: acked.readiness_notes },
      });
      return jsonResponse(acked, 200, req);
    }

    const hospReadinessMatch = /^\/hospitals\/([^/]+)\/readiness$/.exec(path);
    if (method === "PATCH" && hospReadinessMatch) {
      const user = await requireAuth(req, store);
      requireRole(user, ["hospital_staff", "system_admin"]);
      const hospitalId = hospReadinessMatch[1];
      if (user.role === "hospital_staff" && user.hospital_id !== hospitalId) {
        throw new HttpError(403, "Cannot update another hospital's readiness");
      }
      const hospital = await store.getHospitalById(hospitalId);
      if (!hospital) throw new HttpError(404, "Hospital not found");
      const body = await parseJson(
        req,
        z.object({
          capacity_status: z.enum(["accepting", "limited", "diverting", "unknown"]).optional(),
          er_beds_available: z.number().int().nonnegative().nullable().optional(),
          icu_beds_available: z.number().int().nonnegative().nullable().optional(),
        }),
      );
      if (
        body.er_beds_available != null &&
        hospital.er_beds_total != null &&
        body.er_beds_available > hospital.er_beds_total
      ) {
        throw new HttpError(400, "Available ER beds cannot exceed total ER beds");
      }
      if (
        body.icu_beds_available != null &&
        hospital.icu_beds_total != null &&
        body.icu_beds_available > hospital.icu_beds_total
      ) {
        throw new HttpError(400, "Available ICU beds cannot exceed total ICU beds");
      }
      const updated = await store.updateHospitalReadiness(hospitalId, {
        capacity_status: body.capacity_status as HospitalCapacityStatus | undefined,
        er_beds_available: body.er_beds_available,
        icu_beds_available: body.icu_beds_available,
      });
      if (!updated) throw new HttpError(404, "Hospital not found");
      await store.recordAudit({
        actor_id: user.id,
        actor_role: user.role,
        action: "hospital.readiness_updated",
        resource_type: "hospital",
        resource_id: hospitalId,
        after_state: {
          capacity_status: updated.capacity_status,
          er_beds_available: updated.er_beds_available,
          icu_beds_available: updated.icu_beds_available,
        },
      });
      return jsonResponse(updated, 200, req);
    }

    // Notifications
    if (method === "POST" && path === "/notifications/register-device") {
      const user = await requireAuth(req, store);
      const body = await parseJson(
        req,
        z.object({
          platform: z.enum(["ios", "android", "web"]),
          push_token: z.string().min(4).max(255),
          app_version: z.string().max(32).nullable().optional(),
          sensor_capabilities: z.record(z.unknown()).nullable().optional(),
        }),
      );
      return jsonResponse(await store.registerDevice(user.id, body), 201, req);
    }

    if (method === "POST" && path === "/notifications/send") {
      const user = await requireAuth(req, store);
      requireRole(user, ["emergency_coordinator", "system_admin"]);
      const body = await parseJson(
        req,
        z.object({
          incident_id: z.string().uuid(),
          channel: z.enum(["push", "sms", "in_app"]),
          destination: z.string().min(2).max(255),
          message: z.string().min(1).max(1000),
        }),
      );
      const incident = await store.getIncidentById(body.incident_id);
      if (!incident) throw new HttpError(404, "Incident not found");
      const sent = await store.sendEmergencyNotification({
        incident_id: incident.id,
        channel: body.channel,
        destination: body.destination,
        is_simulated: incident.is_simulated,
        payload: { message: body.message },
      });
      return jsonResponse(sent, 201, req);
    }

    if (method === "GET" && path === "/notifications/history") {
      const user = await requireAuth(req, store);
      const incidentId = url.searchParams.get("incident_id");
      return jsonResponse(await store.listNotificationHistory(user, incidentId), 200, req);
    }

    const retryNotifMatch = /^\/notifications\/([^/]+)\/retry$/.exec(path);
    if (method === "POST" && retryNotifMatch) {
      const user = await requireAuth(req, store);
      requireRole(user, ["emergency_coordinator", "system_admin"]);
      const retried = await store.retryEmergencyNotification(retryNotifMatch[1]);
      if (!retried) throw new HttpError(404, "Notification not found");
      return jsonResponse(retried, 200, req);
    }

    // Analytics
    if (method === "GET" && path === "/analytics/overview") {
      const user = await requireAuth(req, store);
      requireRole(user, ["emergency_coordinator", "hospital_staff", "system_admin"]);
      const raw = await store.getAnalyticsRaw();
      const statusDist: Record<string, number> = {};
      let simulatedCount = 0;
      const incById = new Map<string, Incident>();
      for (const i of raw.incidents) {
        statusDist[i.status] = (statusDist[i.status] ?? 0) + 1;
        if (i.is_simulated) simulatedCount += 1;
        incById.set(i.id, i);
      }
      const assignDelays: number[] = [];
      for (const a of raw.assignments) {
        const inc = incById.get(a.incident_id);
        if (inc && a.assigned_at && inc.created_at) {
          assignDelays.push(
            Math.max(0, (new Date(a.assigned_at).getTime() - new Date(inc.created_at).getTime()) / 1000),
          );
        }
      }
      const ackDelays: number[] = [];
      for (const hn of raw.hospital_notifications) {
        if (hn.acknowledged_at && hn.created_at) {
          ackDelays.push(
            Math.max(0, (new Date(hn.acknowledged_at).getTime() - new Date(hn.created_at).getTime()) / 1000),
          );
        }
      }
      const emergDist: Record<string, number> = {};
      for (const n of raw.emergency_notifications) {
        emergDist[n.status] = (emergDist[n.status] ?? 0) + 1;
      }
      const aiHealth = getAiHealth();

      return jsonResponse(
        {
          incidents: {
            total: raw.incidents.length,
            measured_count: raw.incidents.length - simulatedCount,
            simulated_count: simulatedCount,
            status_distribution: statusDist,
            label: "Measured + Demo/Simulated (see counts)",
          },
          timings: {
            avg_assignment_seconds:
              assignDelays.length > 0
                ? Number((assignDelays.reduce((a, b) => a + b, 0) / assignDelays.length).toFixed(1))
                : null,
            avg_hospital_ack_seconds:
              ackDelays.length > 0
                ? Number((ackDelays.reduce((a, b) => a + b, 0) / ackDelays.length).toFixed(1))
                : null,
            sample_sizes: {
              assignments: assignDelays.length,
              hospital_acks: ackDelays.length,
            },
            label: "Measured from stored event timestamps",
          },
          notifications: {
            emergency_delivery_distribution: emergDist,
            hospital_notifications_total: raw.hospital_notifications.length,
            label: "Measured",
          },
          ai_model: {
            model_name: aiHealth.model_name,
            model_version: aiHealth.model_version,
            evaluation_summary: aiHealth.evaluation_summary,
            label: "Model-evaluation (synthetic/controlled validation split)",
          },
        },
        200,
        req,
      );
    }

    // Admin
    if (method === "GET" && path === "/admin/audit-logs") {
      const user = await requireAuth(req, store);
      requireRole(user, ["system_admin"]);
      const limitParam = Number(url.searchParams.get("limit") || 50);
      const limit = Number.isFinite(limitParam) ? Math.max(1, Math.min(200, Math.floor(limitParam))) : 50;
      return jsonResponse(await store.listAuditLogs(limit), 200, req);
    }

    if (method === "GET" && path === "/admin/users") {
      const user = await requireAuth(req, store);
      requireRole(user, ["system_admin"]);
      return jsonResponse(await store.listUsers(), 200, req);
    }

    const adminRoleMatch = /^\/admin\/users\/([^/]+)\/role$/.exec(path);
    if (method === "PATCH" && adminRoleMatch) {
      const actor = await requireAuth(req, store);
      requireRole(actor, ["system_admin"]);
      const targetId = adminRoleMatch[1];
      const existing = await store.getProfileById(targetId);
      if (!existing) throw new HttpError(404, "User not found");
      const body = await parseJson(req, z.object({ role: userRoleSchema }));
      const updated = await store.updateUserRole(targetId, body.role);
      if (!updated) throw new HttpError(404, "User not found");
      await store.recordAudit({
        actor_id: actor.id,
        actor_role: actor.role,
        action: "user.role_updated",
        resource_type: "profile",
        resource_id: targetId,
        before_state: { role: existing.role },
        after_state: { role: updated.role },
      });
      return jsonResponse(updated, 200, req);
    }

    // Realtime polling event feed (replaces stateful WebSocket in Netlify serverless)
    if (method === "GET" && path === "/events") {
      const user = await requireAuth(req, store);
      const since = url.searchParams.get("since");
      const events = await store.listEventsSince(since);
      // Filter sensitive events for citizen/hospital/operator
      const filtered = events.filter((e) => {
        if (user.role === "emergency_coordinator" || user.role === "system_admin") return true;
        if (user.role === "hospital_staff") {
          return e.event_type === "hospital.notified" || e.event_type === "hospital.acknowledged";
        }
        if (user.role === "ambulance_operator") {
          return (
            e.event_type === "ambulance.assigned" ||
            e.event_type === "ambulance.status_updated" ||
            e.event_type === "ambulance.location_updated"
          );
        }
        return false;
      });
      return jsonResponse({ events: filtered, server_time: new Date().toISOString() }, 200, req);
    }

    throw new HttpError(404, `Route not found: ${method} ${path}`);
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(
        {
          error: {
            code: `HTTP_${err.status}`,
            message: err.message,
            details: err.details ?? null,
          },
        },
        err.status,
        req,
      );
    }
    const msg = err instanceof Error ? err.message : "Internal server error";
    return jsonResponse(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: msg,
          details: null,
        },
      },
      500,
      req,
    );
  }
}

export default handleApiRequest;
