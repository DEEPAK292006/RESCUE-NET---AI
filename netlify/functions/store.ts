import crypto from "node:crypto";
import { Pool } from "pg";
import type {
  AiPredictionRecord,
  Ambulance,
  AmbulanceAssignment,
  AmbulanceStatus,
  AssignmentStatus,
  AuditLogEntry,
  DetectCrashResponse,
  DetectionSource,
  EmergencyContact,
  Hospital,
  HospitalCapability,
  HospitalCapacityStatus,
  HospitalIntegrationStatus,
  HospitalNotification,
  Incident,
  IncidentDetailResponse,
  IncidentSeverity,
  IncidentStatus,
  IncidentTimelineEntry,
  NotificationStatus,
  PredictionClass,
  RealtimeEventEnvelope,
  RouteGeometry,
  SensorSample,
  UserProfile,
  UserRole,
} from "@rescuenet/shared-types";
import { hashPassword } from "./auth";
import { computeCapacityLabel } from "./routing";

export interface EmergencyNotificationRecord {
  id: string;
  incident_id: string;
  recipient_profile_id: string | null;
  recipient_contact_id: string | null;
  channel: string;
  destination: string;
  status: NotificationStatus;
  payload: Record<string, unknown>;
  retry_count: number;
  last_error: string | null;
  is_simulated: boolean;
  sent_at: string | null;
  created_at: string;
}

interface StoredProfile extends UserProfile {
  password_hash: string;
}

interface StoredHospital extends Omit<Hospital, "display_capacity_label"> {}

interface IdempotencyEntry {
  key: string;
  endpoint: string;
  actor_id: string;
  response_status: number;
  response_body: Record<string, unknown>;
  created_at: string;
}

interface DeviceRegistrationRecord {
  id: string;
  user_id: string;
  platform: string;
  push_token: string;
  app_version: string | null;
  sensor_capabilities: Record<string, unknown> | null;
  last_seen_at: string;
  is_active: boolean;
  created_at: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "string") return val;
  return nowIso();
}

function toIsoOrNull(val: unknown): string | null {
  if (val == null) return null;
  return toIso(val);
}

function uuid(): string {
  return crypto.randomUUID();
}

function isDemoModeEnabled(): boolean {
  return process.env.DEMO_MODE !== "false";
}

function buildSeedData() {
  const created = nowIso();
  const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  const pwHash = hashPassword("DemoPass123!");

  const hospitals: StoredHospital[] = [
    {
      id: "11111111-1111-4111-8111-111111111101",
      name: "[SIMULATED] Valley Regional Trauma Center",
      address: "420 Foothill Pkwy, Rural Sector North",
      city: "Demo County",
      latitude: 37.4848,
      longitude: -122.1484,
      contact_phone: "+1-555-0101",
      contact_email: "trauma@demo.rescuenet.example.com",
      integration_status: "verified",
      capacity_status: "accepting",
      er_beds_total: 16,
      er_beds_available: 6,
      icu_beds_total: 8,
      icu_beds_available: 3,
      capacity_updated_at: created,
      is_simulated: true,
    },
    {
      id: "11111111-1111-4111-8111-111111111102",
      name: "[SIMULATED] St. Jude Community Hospital",
      address: "88 Oak Creek Rd, Demo County",
      city: "Demo County",
      latitude: 37.4419,
      longitude: -122.143,
      contact_phone: "+1-555-0102",
      contact_email: "community@demo.rescuenet.example.com",
      integration_status: "not_connected",
      capacity_status: "unknown",
      er_beds_total: null,
      er_beds_available: null,
      icu_beds_total: null,
      icu_beds_available: null,
      capacity_updated_at: null,
      is_simulated: true,
    },
    {
      id: "11111111-1111-4111-8111-111111111103",
      name: "[SIMULATED] Meridian Medical Center",
      address: "1200 Ridgeway Blvd, Demo County",
      city: "Demo County",
      latitude: 37.5082,
      longitude: -122.2211,
      contact_phone: "+1-555-0103",
      contact_email: "meridian@demo.rescuenet.example.com",
      integration_status: "self_reported",
      capacity_status: "limited",
      er_beds_total: 12,
      er_beds_available: 2,
      icu_beds_total: 4,
      icu_beds_available: 1,
      capacity_updated_at: twoHoursAgo,
      is_simulated: true,
    },
  ];

  const capabilities: HospitalCapability[] = [
    {
      id: uuid(),
      hospital_id: "11111111-1111-4111-8111-111111111101",
      department_name: "Trauma & Orthopedics",
      trauma_level: "Level I (Simulated)",
      specialists_available: ["Trauma Surgeon", "Orthopedic Surgeon"],
      declared_equipment: ["CT Scanner", "Blood Bank", "Ventilators"],
      is_available: true,
      updated_at: created,
    },
    {
      id: uuid(),
      hospital_id: "11111111-1111-4111-8111-111111111101",
      department_name: "Emergency Medicine",
      trauma_level: "Level I (Simulated)",
      specialists_available: ["Emergency Physician"],
      declared_equipment: ["Defibrillator", "Ultrasound"],
      is_available: true,
      updated_at: created,
    },
    {
      id: uuid(),
      hospital_id: "11111111-1111-4111-8111-111111111102",
      department_name: "General Emergency",
      trauma_level: "Unverified",
      specialists_available: [],
      declared_equipment: [],
      is_available: false,
      updated_at: created,
    },
    {
      id: uuid(),
      hospital_id: "11111111-1111-4111-8111-111111111103",
      department_name: "Neuro & Trauma",
      trauma_level: "Level II (Simulated)",
      specialists_available: ["Neurosurgeon"],
      declared_equipment: ["CT Scanner"],
      is_available: true,
      updated_at: created,
    },
  ];

  const ambulances: Ambulance[] = [
    {
      id: "22222222-2222-4222-8222-222222222201",
      hospital_id: "11111111-1111-4111-8111-111111111101",
      unit_code: "SIM-AMB-01",
      vehicle_type: "ALS Trauma Unit",
      status: "available",
      current_latitude: 37.472,
      current_longitude: -122.175,
      last_location_at: created,
      equipment_summary: { oxygen: true, aed: true, spinal_board: true, simulated: true },
      is_simulated: true,
      updated_at: created,
    },
    {
      id: "22222222-2222-4222-8222-222222222202",
      hospital_id: "11111111-1111-4111-8111-111111111103",
      unit_code: "SIM-AMB-02",
      vehicle_type: "BLS Response Unit",
      status: "available",
      current_latitude: 37.501,
      current_longitude: -122.21,
      last_location_at: created,
      equipment_summary: { oxygen: true, aed: true, simulated: true },
      is_simulated: true,
      updated_at: created,
    },
  ];

  const profiles: StoredProfile[] = [
    {
      id: "33333333-3333-4333-8333-333333333301",
      email: "citizen@demo.rescuenet.example.com",
      password_hash: pwHash,
      full_name: "[SIMULATED] Alex Rider (Citizen)",
      phone: "+1-555-0201",
      role: "citizen",
      hospital_id: null,
      ambulance_id: null,
      blood_type: "O+",
      medical_notes: "Demo motorcycle rider profile; no real medical record.",
      is_active: true,
      is_simulated: true,
      created_at: created,
      updated_at: created,
    },
    {
      id: "33333333-3333-4333-8333-333333333302",
      email: "operator@demo.rescuenet.example.com",
      password_hash: pwHash,
      full_name: "[SIMULATED] Jordan Cruz (Paramedic)",
      phone: "+1-555-0202",
      role: "ambulance_operator",
      hospital_id: "11111111-1111-4111-8111-111111111101",
      ambulance_id: "22222222-2222-4222-8222-222222222201",
      blood_type: null,
      medical_notes: null,
      is_active: true,
      is_simulated: true,
      created_at: created,
      updated_at: created,
    },
    {
      id: "33333333-3333-4333-8333-333333333303",
      email: "hospital@demo.rescuenet.example.com",
      password_hash: pwHash,
      full_name: "[SIMULATED] Dr. Priya Nair (Trauma Lead)",
      phone: "+1-555-0203",
      role: "hospital_staff",
      hospital_id: "11111111-1111-4111-8111-111111111101",
      ambulance_id: null,
      blood_type: null,
      medical_notes: null,
      is_active: true,
      is_simulated: true,
      created_at: created,
      updated_at: created,
    },
    {
      id: "33333333-3333-4333-8333-333333333304",
      email: "coordinator@demo.rescuenet.example.com",
      password_hash: pwHash,
      full_name: "[SIMULATED] Samira Chen (EOC Coordinator)",
      phone: "+1-555-0204",
      role: "emergency_coordinator",
      hospital_id: null,
      ambulance_id: null,
      blood_type: null,
      medical_notes: null,
      is_active: true,
      is_simulated: true,
      created_at: created,
      updated_at: created,
    },
    {
      id: "33333333-3333-4333-8333-333333333305",
      email: "admin@demo.rescuenet.example.com",
      password_hash: pwHash,
      full_name: "[SIMULATED] Morgan Vance (System Admin)",
      phone: "+1-555-0205",
      role: "system_admin",
      hospital_id: null,
      ambulance_id: null,
      blood_type: null,
      medical_notes: null,
      is_active: true,
      is_simulated: true,
      created_at: created,
      updated_at: created,
    },
  ];

  const contacts: EmergencyContact[] = [
    {
      id: uuid(),
      user_id: "33333333-3333-4333-8333-333333333301",
      name: "[SIMULATED] Maya Rider",
      phone: "+1-555-0991",
      relationship: "Sister",
      priority_order: 1,
      is_simulated: true,
      created_at: created,
    },
  ];

  const operatorMap: Record<string, string> = {
    "33333333-3333-4333-8333-333333333302": "22222222-2222-4222-8222-222222222201",
  };

  return { hospitals, capabilities, ambulances, profiles, contacts, operatorMap };
}

function hydrateHospital(h: StoredHospital, caps: HospitalCapability[]): Hospital {
  const { integration_status, label } = computeCapacityLabel(h);
  return {
    ...h,
    integration_status,
    display_capacity_label: label,
    capabilities: caps,
  };
}

function stripPassword(p: StoredProfile): UserProfile {
  const { password_hash: _pw, ...rest } = p;
  return rest;
}

class MemoryStore {
  public readonly mode = "in_memory_demo" as const;
  private hospitals: StoredHospital[] = [];
  private capabilities: HospitalCapability[] = [];
  private ambulances: Ambulance[] = [];
  private profiles: StoredProfile[] = [];
  private contacts: EmergencyContact[] = [];
  private operatorMap: Record<string, string> = {};
  private incidents: Incident[] = [];
  private sensorEvents: Array<{ incident_id: string; sampling_hz: number; samples: SensorSample[]; created_at: string }> = [];
  private aiPredictions: AiPredictionRecord[] = [];
  private assignments: AmbulanceAssignment[] = [];
  private hospitalNotifications: HospitalNotification[] = [];
  private emergencyNotifications: EmergencyNotificationRecord[] = [];
  private timeline: IncidentTimelineEntry[] = [];
  private auditLogs: AuditLogEntry[] = [];
  private idempotency: IdempotencyEntry[] = [];
  private devices: DeviceRegistrationRecord[] = [];
  private events: RealtimeEventEnvelope[] = [];

  constructor() {
    if (isDemoModeEnabled()) {
      const seed = buildSeedData();
      this.hospitals = seed.hospitals;
      this.capabilities = seed.capabilities;
      this.ambulances = seed.ambulances;
      this.profiles = seed.profiles;
      this.contacts = seed.contacts;
      this.operatorMap = seed.operatorMap;
    }
  }

  private emit(evt: Omit<RealtimeEventEnvelope, "timestamp">): void {
    this.events.push({ ...evt, timestamp: nowIso() });
    if (this.events.length > 200) {
      this.events = this.events.slice(-200);
    }
  }

  async health() {
    return {
      status: "ok" as const,
      database: "in_memory_demo" as const,
      demo_mode: isDemoModeEnabled(),
      runtime: "netlify-functions" as const,
    };
  }

  async getProfileByEmail(email: string): Promise<StoredProfile | null> {
    const target = email.trim().toLowerCase();
    return this.profiles.find((p) => p.email.toLowerCase() === target) ?? null;
  }

  async getProfileById(id: string): Promise<UserProfile | null> {
    const p = this.profiles.find((u) => u.id === id);
    return p ? stripPassword(p) : null;
  }

  async createProfile(input: {
    email: string;
    password_hash: string;
    full_name: string;
    phone?: string | null;
    role?: UserRole;
  }): Promise<UserProfile> {
    const ts = nowIso();
    const profile: StoredProfile = {
      id: uuid(),
      email: input.email.trim().toLowerCase(),
      password_hash: input.password_hash,
      full_name: input.full_name.trim(),
      phone: input.phone ?? null,
      role: input.role ?? "citizen",
      hospital_id: null,
      ambulance_id: null,
      blood_type: null,
      medical_notes: null,
      is_active: true,
      is_simulated: false,
      created_at: ts,
      updated_at: ts,
    };
    this.profiles.push(profile);
    return stripPassword(profile);
  }

  async updateProfile(
    id: string,
    patch: Partial<Pick<UserProfile, "full_name" | "phone" | "blood_type" | "medical_notes">>,
  ): Promise<UserProfile | null> {
    const p = this.profiles.find((u) => u.id === id);
    if (!p) return null;
    if (patch.full_name !== undefined) p.full_name = patch.full_name.trim();
    if (patch.phone !== undefined) p.phone = patch.phone;
    if (patch.blood_type !== undefined) p.blood_type = patch.blood_type;
    if (patch.medical_notes !== undefined) p.medical_notes = patch.medical_notes;
    p.updated_at = nowIso();
    return stripPassword(p);
  }

  async listUsers(): Promise<UserProfile[]> {
    return [...this.profiles]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map(stripPassword);
  }

  async updateUserRole(id: string, role: UserRole): Promise<UserProfile | null> {
    const p = this.profiles.find((u) => u.id === id);
    if (!p) return null;
    p.role = role;
    p.updated_at = nowIso();
    return stripPassword(p);
  }

  async getOperatorAmbulanceId(profileId: string): Promise<string | null> {
    return this.operatorMap[profileId] ?? null;
  }

  async listEmergencyContacts(userId: string): Promise<EmergencyContact[]> {
    return this.contacts
      .filter((c) => c.user_id === userId)
      .sort((a, b) => a.priority_order - b.priority_order);
  }

  async addEmergencyContact(
    userId: string,
    input: { name: string; phone: string; relationship: string; priority_order: number },
  ): Promise<EmergencyContact> {
    const contact: EmergencyContact = {
      id: uuid(),
      user_id: userId,
      name: input.name.trim(),
      phone: input.phone.trim(),
      relationship: input.relationship.trim(),
      priority_order: input.priority_order,
      is_simulated: userId.startsWith("33333333-"),
      created_at: nowIso(),
    };
    this.contacts.push(contact);
    return contact;
  }

  async deleteEmergencyContact(userId: string, contactId: string): Promise<boolean> {
    const idx = this.contacts.findIndex((c) => c.id === contactId && c.user_id === userId);
    if (idx === -1) return false;
    this.contacts.splice(idx, 1);
    return true;
  }

  async getIdempotentResponse(
    key: string,
    endpoint: string,
    actorId: string,
  ): Promise<Record<string, unknown> | null> {
    const hit = this.idempotency.find(
      (r) => r.key === key && r.endpoint === endpoint && r.actor_id === actorId,
    );
    return hit ? hit.response_body : null;
  }

  async storeIdempotentResponse(entry: {
    key: string;
    endpoint: string;
    actor_id: string;
    response_status: number;
    response_body: Record<string, unknown>;
  }): Promise<void> {
    if (this.idempotency.some((r) => r.key === entry.key)) return;
    this.idempotency.push({ ...entry, created_at: nowIso() });
  }

  async createIncident(input: {
    reporter: UserProfile;
    idempotency_key: string | null;
    severity: IncidentSeverity;
    detection_source: DetectionSource;
    latitude: number;
    longitude: number;
    location_accuracy_m: number | null;
    location_label: string | null;
    description: string | null;
    is_simulated: boolean;
    samples?: SensorSample[];
    sampling_hz: number;
    ai_result?: DetectCrashResponse | null;
  }): Promise<Incident> {
    const ts = nowIso();
    const incident: Incident = {
      id: uuid(),
      reporter_id: input.reporter.id,
      idempotency_key: input.idempotency_key,
      status: "active_sos",
      severity: input.severity,
      detection_source: input.detection_source,
      latitude: input.latitude,
      longitude: input.longitude,
      location_accuracy_m: input.location_accuracy_m,
      location_label: input.location_label,
      description: input.description,
      is_simulated: input.is_simulated || input.reporter.is_simulated,
      confirmed_at: ts,
      completed_at: null,
      created_at: ts,
      updated_at: ts,
    };
    this.incidents.push(incident);

    if (input.samples && input.samples.length > 0 && input.ai_result) {
      this.sensorEvents.push({
        incident_id: incident.id,
        sampling_hz: input.sampling_hz,
        samples: input.samples,
        created_at: ts,
      });
      this.aiPredictions.push({
        id: uuid(),
        incident_id: incident.id,
        model_name: input.ai_result.model_name,
        model_version: input.ai_result.model_version,
        predicted_class: input.ai_result.predicted_class,
        confidence_score: input.ai_result.confidence_score,
        class_probabilities: input.ai_result.class_probabilities,
        impact_gate_passed: input.ai_result.impact_gate_passed,
        consecutive_frames: input.ai_result.impact_gate_passed ? 3 : 1,
        explanation_summary: input.ai_result.explanation_summary,
        limitations_notice: input.ai_result.limitations_notice,
        is_simulated: incident.is_simulated,
        created_at: ts,
      });
    }

    this.timeline.push({
      id: uuid(),
      incident_id: incident.id,
      actor_id: input.reporter.id,
      event_type: "incident.created",
      title: `Emergency incident reported${incident.is_simulated ? " [SIMULATED]" : ""}`,
      detail: `Source: ${incident.detection_source}, Severity: ${incident.severity}`,
      metadata: { latitude: incident.latitude, longitude: incident.longitude },
      created_at: ts,
    });

    const contacts = await this.listEmergencyContacts(input.reporter.id);
    for (const c of contacts) {
      await this.sendEmergencyNotification({
        incident_id: incident.id,
        channel: "sms",
        destination: c.phone,
        recipient_contact_id: c.id,
        is_simulated: incident.is_simulated,
        payload: {
          contact_name: c.name,
          latitude: incident.latitude,
          longitude: incident.longitude,
          is_simulated: incident.is_simulated,
        },
      });
    }

    this.emit({
      event_type: "incident.created",
      incident_id: incident.id,
      is_simulated: incident.is_simulated,
      payload: incident as unknown as Record<string, unknown>,
    });

    return incident;
  }

  async listIncidents(
    user: UserProfile,
    filters: { status?: IncidentStatus; is_simulated?: boolean; search?: string },
  ): Promise<Incident[]> {
    let rows = [...this.incidents];
    if (user.role === "citizen") {
      rows = rows.filter((i) => i.reporter_id === user.id);
    } else if (user.role === "ambulance_operator") {
      const ambId = await this.getOperatorAmbulanceId(user.id);
      if (!ambId) return [];
      const assignedIds = new Set(
        this.assignments.filter((a) => a.ambulance_id === ambId).map((a) => a.incident_id),
      );
      rows = rows.filter((i) => assignedIds.has(i.id));
    } else if (user.role === "hospital_staff") {
      if (!user.hospital_id) return [];
      const notifiedIds = new Set(
        this.hospitalNotifications
          .filter((n) => n.hospital_id === user.hospital_id)
          .map((n) => n.incident_id),
      );
      rows = rows.filter((i) => notifiedIds.has(i.id));
    }

    if (filters.status) rows = rows.filter((i) => i.status === filters.status);
    if (filters.is_simulated !== undefined) rows = rows.filter((i) => i.is_simulated === filters.is_simulated);
    if (filters.search) {
      const q = filters.search.trim().toLowerCase();
      rows = rows.filter(
        (i) =>
          (i.location_label ?? "").toLowerCase().includes(q) ||
          (i.description ?? "").toLowerCase().includes(q),
      );
    }
    return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async getIncidentById(id: string): Promise<Incident | null> {
    return this.incidents.find((i) => i.id === id) ?? null;
  }

  async getLatestSensorEventForIncident(
    incidentId: string,
  ): Promise<{ samples: SensorSample[]; sampling_hz: number } | null> {
    const matches = this.sensorEvents
      .filter((s) => s.incident_id === incidentId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (!matches[0]) return null;
    return { samples: matches[0].samples, sampling_hz: matches[0].sampling_hz };
  }

  async hasOperatorAssignment(incidentId: string, ambulanceId: string): Promise<boolean> {
    return this.assignments.some((a) => a.incident_id === incidentId && a.ambulance_id === ambulanceId);
  }

  async hasHospitalNotification(incidentId: string, hospitalId: string): Promise<boolean> {
    return this.hospitalNotifications.some((n) => n.incident_id === incidentId && n.hospital_id === hospitalId);
  }

  async getIncidentDetail(id: string): Promise<IncidentDetailResponse | null> {
    const incident = await this.getIncidentById(id);
    if (!incident) return null;

    const aiPredictions = this.aiPredictions
      .filter((p) => p.incident_id === id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    const assignments = this.assignments
      .filter((a) => a.incident_id === id)
      .sort((a, b) => b.assigned_at.localeCompare(a.assigned_at))
      .map((a) => ({
        ...a,
        ambulance: this.ambulances.find((amb) => amb.id === a.ambulance_id),
      }));

    const hospitalNotifications = this.hospitalNotifications
      .filter((n) => n.incident_id === id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((n) => ({
        ...n,
        hospital_name: this.hospitals.find((h) => h.id === n.hospital_id)?.name,
      }));

    const timeline = this.timeline
      .filter((t) => t.incident_id === id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    return {
      incident,
      ai_predictions: aiPredictions,
      assignments,
      hospital_notifications: hospitalNotifications,
      timeline,
    };
  }

  async updateIncidentStatus(
    id: string,
    status: IncidentStatus,
    actor: UserProfile,
    note?: string | null,
  ): Promise<Incident | null> {
    const inc = this.incidents.find((i) => i.id === id);
    if (!inc) return null;
    const oldStatus = inc.status;
    const ts = nowIso();
    inc.status = status;
    inc.updated_at = ts;
    if (status === "completed") inc.completed_at = ts;

    this.timeline.push({
      id: uuid(),
      incident_id: inc.id,
      actor_id: actor.id,
      event_type: "incident.status_updated",
      title: `Status updated to ${status}`,
      detail: note || `Changed from ${oldStatus} to ${status}`,
      metadata: null,
      created_at: ts,
    });
    this.emit({
      event_type: "incident.updated",
      incident_id: inc.id,
      is_simulated: inc.is_simulated,
      payload: inc as unknown as Record<string, unknown>,
    });
    return inc;
  }

  async listAmbulances(operatorAmbulanceId?: string | null): Promise<Ambulance[]> {
    let rows = [...this.ambulances];
    if (operatorAmbulanceId !== undefined) {
      if (!operatorAmbulanceId) return [];
      rows = rows.filter((a) => a.id === operatorAmbulanceId);
    }
    return rows.sort((a, b) => a.unit_code.localeCompare(b.unit_code));
  }

  async listAvailableAmbulances(): Promise<Ambulance[]> {
    return this.ambulances
      .filter((a) => a.status === "available")
      .sort((a, b) => a.unit_code.localeCompare(b.unit_code));
  }

  async getAmbulanceById(id: string): Promise<Ambulance | null> {
    return this.ambulances.find((a) => a.id === id) ?? null;
  }

  async assignAmbulance(input: {
    incident: Incident;
    ambulance: Ambulance;
    actor: UserProfile;
    routing_source: "osrm" | "straight_line_fallback";
    estimated_distance_km: number;
    estimated_eta_minutes: number;
    route_geometry: RouteGeometry | null;
  }): Promise<AmbulanceAssignment> {
    const ts = nowIso();
    const assignment: AmbulanceAssignment = {
      id: uuid(),
      incident_id: input.incident.id,
      ambulance_id: input.ambulance.id,
      assigned_by: input.actor.id,
      status: "assigned",
      routing_source: input.routing_source,
      estimated_distance_km: input.estimated_distance_km,
      estimated_eta_minutes: input.estimated_eta_minutes,
      route_geometry: input.route_geometry,
      is_estimate: true,
      is_simulated: input.incident.is_simulated || input.ambulance.is_simulated,
      assigned_at: ts,
      arrived_at: null,
      completed_at: null,
      ambulance: input.ambulance,
    };
    this.assignments.push(assignment);

    const amb = this.ambulances.find((a) => a.id === input.ambulance.id);
    if (amb) {
      amb.status = "assigned";
      amb.updated_at = ts;
      assignment.ambulance = amb;
    }
    const inc = this.incidents.find((i) => i.id === input.incident.id);
    if (inc) {
      inc.status = "ambulance_assigned";
      inc.updated_at = ts;
    }

    this.timeline.push({
      id: uuid(),
      incident_id: input.incident.id,
      actor_id: input.actor.id,
      event_type: "ambulance.assigned",
      title: `Ambulance ${input.ambulance.unit_code} assigned`,
      detail: `Confirmed by coordinator ${input.actor.full_name}. Estimated ETA: ${assignment.estimated_eta_minutes} min (${assignment.routing_source}).`,
      metadata: { ambulance_id: input.ambulance.id, eta_minutes: assignment.estimated_eta_minutes },
      created_at: ts,
    });

    this.emit({
      event_type: "ambulance.assigned",
      incident_id: input.incident.id,
      is_simulated: assignment.is_simulated,
      payload: assignment as unknown as Record<string, unknown>,
    });

    return assignment;
  }

  async updateAmbulanceStatus(
    ambulanceId: string,
    status: AmbulanceStatus,
    actor: UserProfile,
    incidentId?: string | null,
  ): Promise<{ ambulance: Ambulance; incident_id: string | null } | null> {
    const amb = this.ambulances.find((a) => a.id === ambulanceId);
    if (!amb) return null;
    const ts = nowIso();
    amb.status = status;
    amb.updated_at = ts;

    const active = incidentId
      ? this.assignments.find((a) => a.ambulance_id === ambulanceId && a.incident_id === incidentId)
      : [...this.assignments]
          .sort((a, b) => b.assigned_at.localeCompare(a.assigned_at))
          .find(
            (a) =>
              a.ambulance_id === ambulanceId && a.status !== "completed" && a.status !== "cancelled",
          );

    const mapping: Partial<Record<AmbulanceStatus, [AssignmentStatus, IncidentStatus]>> = {
      en_route: ["en_route", "en_route"],
      arrived_at_incident: ["arrived_at_incident", "arrived"],
      transporting: ["transporting", "transporting"],
      completed: ["completed", "completed"],
    };

    let incidentIdForEvent: string | null = null;
    if (active) {
      incidentIdForEvent = active.incident_id;
      const mapped = mapping[status];
      const inc = this.incidents.find((i) => i.id === active.incident_id);
      if (mapped) {
        active.status = mapped[0];
        if (status === "arrived_at_incident") active.arrived_at = ts;
        if (status === "completed") {
          active.completed_at = ts;
          amb.status = "available";
        }
        if (inc) {
          inc.status = mapped[1];
          inc.updated_at = ts;
          if (mapped[1] === "completed") inc.completed_at = ts;
        }
      }
      this.timeline.push({
        id: uuid(),
        incident_id: active.incident_id,
        actor_id: actor.id,
        event_type: "ambulance.status_updated",
        title: `Ambulance ${amb.unit_code}: ${status.replace(/_/g, " ")}`,
        detail: `Updated by ${actor.full_name}`,
        metadata: null,
        created_at: ts,
      });
    }

    this.emit({
      event_type: "ambulance.status_updated",
      incident_id: incidentIdForEvent,
      is_simulated: amb.is_simulated,
      payload: amb as unknown as Record<string, unknown>,
    });

    return { ambulance: amb, incident_id: incidentIdForEvent };
  }

  async updateAmbulanceLocation(
    ambulanceId: string,
    latitude: number,
    longitude: number,
  ): Promise<Ambulance | null> {
    const amb = this.ambulances.find((a) => a.id === ambulanceId);
    if (!amb) return null;
    const ts = nowIso();
    amb.current_latitude = latitude;
    amb.current_longitude = longitude;
    amb.last_location_at = ts;
    amb.updated_at = ts;

    this.emit({
      event_type: "ambulance.location_updated",
      incident_id: null,
      is_simulated: amb.is_simulated,
      payload: amb as unknown as Record<string, unknown>,
    });

    return amb;
  }

  async listHospitals(): Promise<Hospital[]> {
    return [...this.hospitals]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((h) => hydrateHospital(h, this.capabilities.filter((c) => c.hospital_id === h.id)));
  }

  async getHospitalById(id: string): Promise<Hospital | null> {
    const h = this.hospitals.find((item) => item.id === id);
    if (!h) return null;
    return hydrateHospital(h, this.capabilities.filter((c) => c.hospital_id === h.id));
  }

  async listHospitalCapabilities(hospitalId: string): Promise<HospitalCapability[]> {
    return this.capabilities.filter((c) => c.hospital_id === hospitalId);
  }

  async notifyHospital(input: {
    incident: Incident;
    hospital: Hospital;
    actor: UserProfile;
    estimated_arrival_minutes: number | null;
    readiness_notes: string | null;
  }): Promise<HospitalNotification> {
    const ts = nowIso();
    const notif: HospitalNotification = {
      id: uuid(),
      incident_id: input.incident.id,
      hospital_id: input.hospital.id,
      sent_by: input.actor.id,
      status: "sent",
      estimated_arrival_minutes: input.estimated_arrival_minutes,
      readiness_notes: input.readiness_notes,
      acknowledged_by: null,
      acknowledged_at: null,
      is_simulated: input.incident.is_simulated || input.hospital.is_simulated,
      created_at: ts,
      hospital_name: input.hospital.name,
    };
    this.hospitalNotifications.push(notif);

    const inc = this.incidents.find((i) => i.id === input.incident.id);
    if (
      inc &&
      ["active_sos", "eoc_verified", "ambulance_assigned", "en_route", "transporting"].includes(inc.status)
    ) {
      inc.status = "hospital_notified";
      inc.updated_at = ts;
    }

    this.timeline.push({
      id: uuid(),
      incident_id: input.incident.id,
      actor_id: input.actor.id,
      event_type: "hospital.notified",
      title: `Hospital notified: ${input.hospital.name}`,
      detail: `Estimated arrival: ${input.estimated_arrival_minutes ?? "TBD"} min`,
      metadata: null,
      created_at: ts,
    });

    this.emit({
      event_type: "hospital.notified",
      incident_id: input.incident.id,
      is_simulated: notif.is_simulated,
      payload: notif as unknown as Record<string, unknown>,
    });

    return notif;
  }

  async listHospitalNotifications(user: UserProfile, hospitalId?: string | null): Promise<HospitalNotification[]> {
    let rows = [...this.hospitalNotifications];
    if (user.role === "hospital_staff") {
      if (!user.hospital_id) return [];
      rows = rows.filter((n) => n.hospital_id === user.hospital_id);
    } else if (hospitalId) {
      rows = rows.filter((n) => n.hospital_id === hospitalId);
    }
    return rows
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((n) => ({
        ...n,
        hospital_name: this.hospitals.find((h) => h.id === n.hospital_id)?.name,
      }));
  }

  async getHospitalNotificationById(id: string): Promise<HospitalNotification | null> {
    const n = this.hospitalNotifications.find((item) => item.id === id);
    if (!n) return null;
    return {
      ...n,
      hospital_name: this.hospitals.find((h) => h.id === n.hospital_id)?.name,
    };
  }

  async acknowledgeHospitalNotification(
    id: string,
    actor: UserProfile,
    readinessNotes?: string | null,
  ): Promise<HospitalNotification | null> {
    const n = this.hospitalNotifications.find((item) => item.id === id);
    if (!n) return null;
    const ts = nowIso();
    n.status = "acknowledged";
    n.acknowledged_by = actor.id;
    n.acknowledged_at = ts;
    if (readinessNotes) n.readiness_notes = readinessNotes;
    const hosp = this.hospitals.find((h) => h.id === n.hospital_id);

    this.timeline.push({
      id: uuid(),
      incident_id: n.incident_id,
      actor_id: actor.id,
      event_type: "hospital.acknowledged",
      title: `Hospital acknowledged: ${hosp ? hosp.name : n.hospital_id}`,
      detail: readinessNotes || "Trauma team notified and preparing intake.",
      metadata: null,
      created_at: ts,
    });

    const out: HospitalNotification = {
      ...n,
      hospital_name: hosp?.name,
    };

    this.emit({
      event_type: "hospital.acknowledged",
      incident_id: n.incident_id,
      is_simulated: n.is_simulated,
      payload: out as unknown as Record<string, unknown>,
    });

    return out;
  }

  async updateHospitalReadiness(
    id: string,
    patch: {
      capacity_status?: HospitalCapacityStatus;
      er_beds_available?: number | null;
      icu_beds_available?: number | null;
    },
  ): Promise<Hospital | null> {
    const h = this.hospitals.find((item) => item.id === id);
    if (!h) return null;
    if (patch.capacity_status !== undefined) h.capacity_status = patch.capacity_status;
    if (patch.er_beds_available !== undefined) h.er_beds_available = patch.er_beds_available;
    if (patch.icu_beds_available !== undefined) h.icu_beds_available = patch.icu_beds_available;
    h.integration_status = "self_reported";
    h.capacity_updated_at = nowIso();
    return hydrateHospital(h, this.capabilities.filter((c) => c.hospital_id === h.id));
  }

  async registerDevice(
    userId: string,
    input: {
      platform: string;
      push_token: string;
      app_version?: string | null;
      sensor_capabilities?: Record<string, unknown> | null;
    },
  ): Promise<{ id: string; registered: true; updated: boolean }> {
    const ts = nowIso();
    const existing = this.devices.find(
      (d) => d.user_id === userId && d.push_token === input.push_token,
    );
    if (existing) {
      existing.last_seen_at = ts;
      existing.app_version = input.app_version ?? null;
      existing.sensor_capabilities = input.sensor_capabilities ?? null;
      existing.is_active = true;
      return { id: existing.id, registered: true, updated: true };
    }
    const created: DeviceRegistrationRecord = {
      id: uuid(),
      user_id: userId,
      platform: input.platform,
      push_token: input.push_token,
      app_version: input.app_version ?? null,
      sensor_capabilities: input.sensor_capabilities ?? null,
      last_seen_at: ts,
      is_active: true,
      created_at: ts,
    };
    this.devices.push(created);
    return { id: created.id, registered: true, updated: false };
  }

  async sendEmergencyNotification(input: {
    incident_id: string;
    channel: string;
    destination: string;
    recipient_contact_id?: string | null;
    recipient_profile_id?: string | null;
    is_simulated: boolean;
    payload: Record<string, unknown>;
  }) {
    const ts = nowIso();
    const suppressed = input.is_simulated || isDemoModeEnabled();
    const notifStatus: NotificationStatus = suppressed ? "suppressed_demo" : "sent";
    const row: EmergencyNotificationRecord = {
      id: uuid(),
      incident_id: input.incident_id,
      recipient_profile_id: input.recipient_profile_id ?? null,
      recipient_contact_id: input.recipient_contact_id ?? null,
      channel: input.channel,
      destination: input.destination,
      status: notifStatus,
      payload: input.payload,
      retry_count: 0,
      last_error: null,
      is_simulated: input.is_simulated,
      sent_at: ts,
      created_at: ts,
    };
    this.emergencyNotifications.push(row);
    return {
      id: row.id,
      incident_id: row.incident_id,
      channel: row.channel,
      status: row.status,
      is_simulated: row.is_simulated,
    };
  }

  async listNotificationHistory(user: UserProfile, incidentId?: string | null) {
    let rows = [...this.emergencyNotifications];
    if (user.role !== "emergency_coordinator" && user.role !== "system_admin") {
      rows = rows.filter((r) => r.recipient_profile_id === user.id);
    }
    if (incidentId) {
      rows = rows.filter((r) => r.incident_id === incidentId);
    }
    return rows
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((r) => ({
        id: r.id,
        incident_id: r.incident_id,
        channel: r.channel,
        destination: r.destination,
        status: r.status,
        retry_count: r.retry_count,
        is_simulated: r.is_simulated,
        created_at: r.created_at,
      }));
  }

  async retryEmergencyNotification(notificationId: string) {
    const row = this.emergencyNotifications.find((r) => r.id === notificationId);
    if (!row) return null;
    row.retry_count += 1;
    row.status = row.is_simulated || isDemoModeEnabled() ? "suppressed_demo" : "sent";
    row.sent_at = nowIso();
    return { id: row.id, status: row.status, retry_count: row.retry_count };
  }

  async getAnalyticsRaw() {
    return {
      incidents: this.incidents,
      assignments: this.assignments,
      hospital_notifications: this.hospitalNotifications,
      emergency_notifications: this.emergencyNotifications,
    };
  }

  async listAuditLogs(limit: number): Promise<AuditLogEntry[]> {
    return [...this.auditLogs]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  async recordAudit(input: {
    actor_id: string | null;
    actor_role: string | null;
    action: string;
    resource_type: string;
    resource_id: string;
    before_state?: Record<string, unknown> | null;
    after_state?: Record<string, unknown> | null;
  }): Promise<void> {
    this.auditLogs.push({
      id: uuid(),
      actor_id: input.actor_id,
      actor_role: input.actor_role,
      action: input.action,
      resource_type: input.resource_type,
      resource_id: input.resource_id,
      before_state: input.before_state ?? null,
      after_state: input.after_state ?? null,
      created_at: nowIso(),
    });
  }

  async listEventsSince(since?: string | null): Promise<RealtimeEventEnvelope[]> {
    if (!since) return this.events.slice(-40);
    return this.events.filter((e) => e.timestamp > since).slice(-50);
  }
}

class PostgresStore {
  public readonly mode = "postgres" as const;
  private pool: Pool;
  private readyPromise: Promise<void> | null = null;

  constructor(databaseUrl: string) {
    const isLocal = databaseUrl.includes("localhost") || databaseUrl.includes("127.0.0.1");
    this.pool = new Pool({
      connectionString: databaseUrl,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 5,
    });
  }

  private async ensureReady(): Promise<void> {
    if (!this.readyPromise) {
      this.readyPromise = this.bootstrap().catch((err) => {
        this.readyPromise = null;
        throw err;
      });
    }
    await this.readyPromise;
  }

  private async bootstrap(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS realtime_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        event_type VARCHAR(64) NOT NULL,
        incident_id UUID,
        is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    if (!isDemoModeEnabled()) return;
    const { rows } = await this.pool.query<{ id: string }>("SELECT id FROM hospitals LIMIT 1");
    if (rows.length > 0) return;

    const seed = buildSeedData();
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      for (const h of seed.hospitals) {
        await client.query(
          `INSERT INTO hospitals (
            id, name, address, city, latitude, longitude, contact_phone, contact_email,
            integration_status, capacity_status, er_beds_total, er_beds_available,
            icu_beds_total, icu_beds_available, capacity_updated_at, is_simulated
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
          ON CONFLICT (id) DO NOTHING`,
          [
            h.id,
            h.name,
            h.address,
            h.city,
            h.latitude,
            h.longitude,
            h.contact_phone,
            h.contact_email,
            h.integration_status,
            h.capacity_status,
            h.er_beds_total,
            h.er_beds_available,
            h.icu_beds_total,
            h.icu_beds_available,
            h.capacity_updated_at,
            h.is_simulated,
          ],
        );
      }
      for (const c of seed.capabilities) {
        await client.query(
          `INSERT INTO hospital_capabilities (
            id, hospital_id, department_name, trauma_level, specialists_available, declared_equipment, is_available
          ) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7)
          ON CONFLICT (hospital_id, department_name) DO NOTHING`,
          [
            c.id,
            c.hospital_id,
            c.department_name,
            c.trauma_level,
            JSON.stringify(c.specialists_available),
            JSON.stringify(c.declared_equipment),
            c.is_available,
          ],
        );
      }
      for (const a of seed.ambulances) {
        await client.query(
          `INSERT INTO ambulances (
            id, hospital_id, unit_code, vehicle_type, status, current_latitude,
            current_longitude, last_location_at, equipment_summary, is_simulated
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)
          ON CONFLICT (id) DO NOTHING`,
          [
            a.id,
            a.hospital_id,
            a.unit_code,
            a.vehicle_type,
            a.status,
            a.current_latitude,
            a.current_longitude,
            a.last_location_at,
            JSON.stringify(a.equipment_summary ?? {}),
            a.is_simulated,
          ],
        );
      }
      for (const p of seed.profiles) {
        await client.query(
          `INSERT INTO profiles (
            id, email, password_hash, full_name, phone, role, hospital_id,
            blood_type, medical_notes, is_active, is_simulated
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
          ON CONFLICT (id) DO NOTHING`,
          [
            p.id,
            p.email,
            p.password_hash,
            p.full_name,
            p.phone,
            p.role,
            p.hospital_id,
            p.blood_type,
            p.medical_notes,
            p.is_active,
            p.is_simulated,
          ],
        );
      }
      await client.query(
        `INSERT INTO ambulance_operators (profile_id, ambulance_id, license_number, on_duty, shift_label)
         VALUES ($1,$2,'SIM-EMT-9042',TRUE,'Day Shift (Demo)')
         ON CONFLICT (profile_id) DO NOTHING`,
        ["33333333-3333-4333-8333-333333333302", "22222222-2222-4222-8222-222222222201"],
      );
      for (const ec of seed.contacts) {
        await client.query(
          `INSERT INTO emergency_contacts (id, user_id, name, phone, relationship, priority_order, is_simulated)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (user_id, phone) DO NOTHING`,
          [ec.id, ec.user_id, ec.name, ec.phone, ec.relationship, ec.priority_order, ec.is_simulated],
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  private async emit(evt: Omit<RealtimeEventEnvelope, "timestamp">): Promise<void> {
    await this.pool.query(
      `INSERT INTO realtime_events (event_type, incident_id, is_simulated, payload)
       VALUES ($1,$2,$3,$4::jsonb)`,
      [evt.event_type, evt.incident_id, evt.is_simulated, JSON.stringify(evt.payload)],
    );
  }

  private mapProfileRow(r: Record<string, unknown>, ambulanceId: string | null): StoredProfile {
    return {
      id: String(r.id),
      email: String(r.email),
      password_hash: String(r.password_hash),
      full_name: String(r.full_name),
      phone: (r.phone as string | null) ?? null,
      role: r.role as UserRole,
      hospital_id: (r.hospital_id as string | null) ?? null,
      ambulance_id: ambulanceId,
      blood_type: (r.blood_type as string | null) ?? null,
      medical_notes: (r.medical_notes as string | null) ?? null,
      is_active: Boolean(r.is_active),
      is_simulated: Boolean(r.is_simulated),
      created_at: toIso(r.created_at),
      updated_at: toIso(r.updated_at),
    };
  }

  private mapIncidentRow(r: Record<string, unknown>): Incident {
    return {
      id: String(r.id),
      reporter_id: String(r.reporter_id),
      idempotency_key: (r.idempotency_key as string | null) ?? null,
      status: r.status as IncidentStatus,
      severity: r.severity as IncidentSeverity,
      detection_source: r.detection_source as DetectionSource,
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      location_accuracy_m: r.location_accuracy_m != null ? Number(r.location_accuracy_m) : null,
      location_label: (r.location_label as string | null) ?? null,
      description: (r.description as string | null) ?? null,
      is_simulated: Boolean(r.is_simulated),
      confirmed_at: toIsoOrNull(r.confirmed_at),
      completed_at: toIsoOrNull(r.completed_at),
      created_at: toIso(r.created_at),
      updated_at: toIso(r.updated_at),
    };
  }

  private mapAmbulanceRow(r: Record<string, unknown>): Ambulance {
    return {
      id: String(r.id),
      hospital_id: (r.hospital_id as string | null) ?? null,
      unit_code: String(r.unit_code),
      vehicle_type: String(r.vehicle_type),
      status: r.status as AmbulanceStatus,
      current_latitude: r.current_latitude != null ? Number(r.current_latitude) : null,
      current_longitude: r.current_longitude != null ? Number(r.current_longitude) : null,
      last_location_at: toIsoOrNull(r.last_location_at),
      equipment_summary: (r.equipment_summary as Record<string, unknown> | null) ?? null,
      is_simulated: Boolean(r.is_simulated),
      updated_at: toIso(r.updated_at),
    };
  }

  private mapHospitalRow(r: Record<string, unknown>, caps: HospitalCapability[]): Hospital {
    const base: StoredHospital = {
      id: String(r.id),
      name: String(r.name),
      address: String(r.address),
      city: String(r.city),
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      contact_phone: String(r.contact_phone),
      contact_email: (r.contact_email as string | null) ?? null,
      integration_status: r.integration_status as HospitalIntegrationStatus,
      capacity_status: r.capacity_status as HospitalCapacityStatus,
      er_beds_total: r.er_beds_total != null ? Number(r.er_beds_total) : null,
      er_beds_available: r.er_beds_available != null ? Number(r.er_beds_available) : null,
      icu_beds_total: r.icu_beds_total != null ? Number(r.icu_beds_total) : null,
      icu_beds_available: r.icu_beds_available != null ? Number(r.icu_beds_available) : null,
      capacity_updated_at: toIsoOrNull(r.capacity_updated_at),
      is_simulated: Boolean(r.is_simulated),
    };
    return hydrateHospital(base, caps);
  }

  private mapCapabilityRow(r: Record<string, unknown>): HospitalCapability {
    return {
      id: String(r.id),
      hospital_id: String(r.hospital_id),
      department_name: String(r.department_name),
      trauma_level: (r.trauma_level as string | null) ?? null,
      specialists_available: Array.isArray(r.specialists_available) ? (r.specialists_available as string[]) : [],
      declared_equipment: Array.isArray(r.declared_equipment) ? (r.declared_equipment as string[]) : [],
      is_available: Boolean(r.is_available),
      updated_at: toIso(r.updated_at),
    };
  }

  async health() {
    await this.ensureReady();
    await this.pool.query("SELECT 1");
    return {
      status: "ok" as const,
      database: "connected" as const,
      demo_mode: isDemoModeEnabled(),
      runtime: "netlify-functions" as const,
    };
  }

  async getOperatorAmbulanceId(profileId: string): Promise<string | null> {
    await this.ensureReady();
    const { rows } = await this.pool.query<{ ambulance_id: string }>(
      "SELECT ambulance_id FROM ambulance_operators WHERE profile_id = $1 LIMIT 1",
      [profileId],
    );
    return rows[0]?.ambulance_id ?? null;
  }

  async getProfileByEmail(email: string): Promise<StoredProfile | null> {
    await this.ensureReady();
    const { rows } = await this.pool.query("SELECT * FROM profiles WHERE LOWER(email) = LOWER($1) LIMIT 1", [
      email.trim(),
    ]);
    if (!rows[0]) return null;
    const ambId =
      rows[0].role === "ambulance_operator" ? await this.getOperatorAmbulanceId(String(rows[0].id)) : null;
    return this.mapProfileRow(rows[0], ambId);
  }

  async getProfileById(id: string): Promise<UserProfile | null> {
    await this.ensureReady();
    const { rows } = await this.pool.query("SELECT * FROM profiles WHERE id = $1 LIMIT 1", [id]);
    if (!rows[0]) return null;
    const ambId =
      rows[0].role === "ambulance_operator" ? await this.getOperatorAmbulanceId(String(rows[0].id)) : null;
    return stripPassword(this.mapProfileRow(rows[0], ambId));
  }

  async createProfile(input: {
    email: string;
    password_hash: string;
    full_name: string;
    phone?: string | null;
    role?: UserRole;
  }): Promise<UserProfile> {
    await this.ensureReady();
    const { rows } = await this.pool.query(
      `INSERT INTO profiles (email, password_hash, full_name, phone, role, is_active, is_simulated)
       VALUES ($1,$2,$3,$4,$5,TRUE,FALSE) RETURNING *`,
      [input.email.trim().toLowerCase(), input.password_hash, input.full_name.trim(), input.phone ?? null, input.role ?? "citizen"],
    );
    return stripPassword(this.mapProfileRow(rows[0], null));
  }

  async updateProfile(
    id: string,
    patch: Partial<Pick<UserProfile, "full_name" | "phone" | "blood_type" | "medical_notes">>,
  ): Promise<UserProfile | null> {
    await this.ensureReady();
    const current = await this.getProfileById(id);
    if (!current) return null;
    const { rows } = await this.pool.query(
      `UPDATE profiles SET full_name=$2, phone=$3, blood_type=$4, medical_notes=$5, updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [
        id,
        patch.full_name !== undefined ? patch.full_name.trim() : current.full_name,
        patch.phone !== undefined ? patch.phone : current.phone,
        patch.blood_type !== undefined ? patch.blood_type : current.blood_type,
        patch.medical_notes !== undefined ? patch.medical_notes : current.medical_notes,
      ],
    );
    return rows[0] ? stripPassword(this.mapProfileRow(rows[0], current.ambulance_id)) : null;
  }

  async listUsers(): Promise<UserProfile[]> {
    await this.ensureReady();
    const { rows } = await this.pool.query("SELECT * FROM profiles ORDER BY created_at DESC");
    return rows.map((r) => stripPassword(this.mapProfileRow(r, null)));
  }

  async updateUserRole(id: string, role: UserRole): Promise<UserProfile | null> {
    await this.ensureReady();
    const { rows } = await this.pool.query(
      "UPDATE profiles SET role=$2, updated_at=NOW() WHERE id=$1 RETURNING *",
      [id, role],
    );
    return rows[0] ? stripPassword(this.mapProfileRow(rows[0], null)) : null;
  }

  async listEmergencyContacts(userId: string): Promise<EmergencyContact[]> {
    await this.ensureReady();
    const { rows } = await this.pool.query(
      "SELECT * FROM emergency_contacts WHERE user_id = $1 ORDER BY priority_order ASC",
      [userId],
    );
    return rows.map((r) => ({
      id: String(r.id),
      user_id: String(r.user_id),
      name: String(r.name),
      phone: String(r.phone),
      relationship: String(r.relationship),
      priority_order: Number(r.priority_order),
      is_simulated: Boolean(r.is_simulated),
      created_at: toIso(r.created_at),
    }));
  }

  async addEmergencyContact(
    userId: string,
    input: { name: string; phone: string; relationship: string; priority_order: number },
  ): Promise<EmergencyContact> {
    await this.ensureReady();
    const { rows } = await this.pool.query(
      `INSERT INTO emergency_contacts (user_id, name, phone, relationship, priority_order, is_simulated)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [userId, input.name.trim(), input.phone.trim(), input.relationship.trim(), input.priority_order, false],
    );
    const r = rows[0];
    return {
      id: String(r.id),
      user_id: String(r.user_id),
      name: String(r.name),
      phone: String(r.phone),
      relationship: String(r.relationship),
      priority_order: Number(r.priority_order),
      is_simulated: Boolean(r.is_simulated),
      created_at: toIso(r.created_at),
    };
  }

  async deleteEmergencyContact(userId: string, contactId: string): Promise<boolean> {
    await this.ensureReady();
    const res = await this.pool.query("DELETE FROM emergency_contacts WHERE id=$1 AND user_id=$2", [
      contactId,
      userId,
    ]);
    return (res.rowCount ?? 0) > 0;
  }

  async getIdempotentResponse(
    key: string,
    endpoint: string,
    actorId: string,
  ): Promise<Record<string, unknown> | null> {
    await this.ensureReady();
    const { rows } = await this.pool.query<{ response_body: Record<string, unknown> }>(
      "SELECT response_body FROM idempotency_records WHERE key=$1 AND endpoint=$2 AND actor_id=$3 LIMIT 1",
      [key, endpoint, actorId],
    );
    return rows[0]?.response_body ?? null;
  }

  async storeIdempotentResponse(entry: {
    key: string;
    endpoint: string;
    actor_id: string;
    response_status: number;
    response_body: Record<string, unknown>;
  }): Promise<void> {
    await this.ensureReady();
    await this.pool.query(
      `INSERT INTO idempotency_records (key, endpoint, actor_id, response_status, response_body)
       VALUES ($1,$2,$3,$4,$5::jsonb) ON CONFLICT (key) DO NOTHING`,
      [entry.key, entry.endpoint, entry.actor_id, entry.response_status, JSON.stringify(entry.response_body)],
    );
  }

  async createIncident(input: {
    reporter: UserProfile;
    idempotency_key: string | null;
    severity: IncidentSeverity;
    detection_source: DetectionSource;
    latitude: number;
    longitude: number;
    location_accuracy_m: number | null;
    location_label: string | null;
    description: string | null;
    is_simulated: boolean;
    samples?: SensorSample[];
    sampling_hz: number;
    ai_result?: DetectCrashResponse | null;
  }): Promise<Incident> {
    await this.ensureReady();
    const isSim = input.is_simulated || input.reporter.is_simulated;
    const { rows } = await this.pool.query(
      `INSERT INTO incidents (
        reporter_id, idempotency_key, status, severity, detection_source, latitude, longitude,
        location_accuracy_m, location_label, description, is_simulated, confirmed_at
      ) VALUES ($1,$2,'active_sos',$3,$4,$5,$6,$7,$8,$9,$10,NOW()) RETURNING *`,
      [
        input.reporter.id,
        input.idempotency_key,
        input.severity,
        input.detection_source,
        input.latitude,
        input.longitude,
        input.location_accuracy_m,
        input.location_label,
        input.description,
        isSim,
      ],
    );
    const incident = this.mapIncidentRow(rows[0]);

    if (input.samples && input.samples.length > 0 && input.ai_result) {
      const se = await this.pool.query<{ id: string }>(
        `INSERT INTO sensor_events (
          incident_id, user_id, sampling_hz, window_size, peak_linear_accel_mss,
          max_gyro_rps, gps_speed_mps, samples_payload
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb) RETURNING id`,
        [
          incident.id,
          input.reporter.id,
          input.sampling_hz,
          input.samples.length,
          input.ai_result.peak_linear_accel_mss,
          input.ai_result.max_gyro_rps,
          input.samples[input.samples.length - 1]?.speed_mps ?? null,
          JSON.stringify(input.samples),
        ],
      );
      await this.pool.query(
        `INSERT INTO ai_predictions (
          incident_id, sensor_event_id, model_name, model_version, predicted_class,
          confidence_score, class_probabilities, impact_gate_passed, consecutive_frames,
          explanation_summary, limitations_notice, is_simulated
        ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12)`,
        [
          incident.id,
          se.rows[0].id,
          input.ai_result.model_name,
          input.ai_result.model_version,
          input.ai_result.predicted_class,
          input.ai_result.confidence_score,
          JSON.stringify(input.ai_result.class_probabilities),
          input.ai_result.impact_gate_passed,
          input.ai_result.impact_gate_passed ? 3 : 1,
          input.ai_result.explanation_summary,
          input.ai_result.limitations_notice,
          isSim,
        ],
      );
    }

    await this.pool.query(
      `INSERT INTO incident_timeline (incident_id, actor_id, event_type, title, detail, metadata)
       VALUES ($1,$2,'incident.created',$3,$4,$5::jsonb)`,
      [
        incident.id,
        input.reporter.id,
        `Emergency incident reported${isSim ? " [SIMULATED]" : ""}`,
        `Source: ${incident.detection_source}, Severity: ${incident.severity}`,
        JSON.stringify({ latitude: incident.latitude, longitude: incident.longitude }),
      ],
    );

    const contacts = await this.listEmergencyContacts(input.reporter.id);
    for (const c of contacts) {
      await this.sendEmergencyNotification({
        incident_id: incident.id,
        channel: "sms",
        destination: c.phone,
        recipient_contact_id: c.id,
        is_simulated: isSim,
        payload: {
          contact_name: c.name,
          latitude: incident.latitude,
          longitude: incident.longitude,
          is_simulated: isSim,
        },
      });
    }

    await this.emit({
      event_type: "incident.created",
      incident_id: incident.id,
      is_simulated: incident.is_simulated,
      payload: incident as unknown as Record<string, unknown>,
    });

    return incident;
  }

  async listIncidents(
    user: UserProfile,
    filters: { status?: IncidentStatus; is_simulated?: boolean; search?: string },
  ): Promise<Incident[]> {
    await this.ensureReady();
    const conds: string[] = [];
    const params: unknown[] = [];
    let joinClause = "";

    if (user.role === "citizen") {
      params.push(user.id);
      conds.push(`i.reporter_id = $${params.length}`);
    } else if (user.role === "ambulance_operator") {
      const ambId = await this.getOperatorAmbulanceId(user.id);
      if (!ambId) return [];
      params.push(ambId);
      joinClause = "JOIN ambulance_assignments aa ON aa.incident_id = i.id";
      conds.push(`aa.ambulance_id = $${params.length}`);
    } else if (user.role === "hospital_staff") {
      if (!user.hospital_id) return [];
      params.push(user.hospital_id);
      joinClause = "JOIN hospital_notifications hn ON hn.incident_id = i.id";
      conds.push(`hn.hospital_id = $${params.length}`);
    }

    if (filters.status) {
      params.push(filters.status);
      conds.push(`i.status = $${params.length}`);
    }
    if (filters.is_simulated !== undefined) {
      params.push(filters.is_simulated);
      conds.push(`i.is_simulated = $${params.length}`);
    }
    if (filters.search?.trim()) {
      params.push(`%${filters.search.trim()}%`);
      conds.push(`(i.location_label ILIKE $${params.length} OR i.description ILIKE $${params.length})`);
    }

    const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
    const { rows } = await this.pool.query(
      `SELECT DISTINCT i.* FROM incidents i ${joinClause} ${where} ORDER BY i.created_at DESC`,
      params,
    );
    return rows.map((r) => this.mapIncidentRow(r));
  }

  async getIncidentById(id: string): Promise<Incident | null> {
    await this.ensureReady();
    const { rows } = await this.pool.query("SELECT * FROM incidents WHERE id=$1 LIMIT 1", [id]);
    return rows[0] ? this.mapIncidentRow(rows[0]) : null;
  }

  async getLatestSensorEventForIncident(
    incidentId: string,
  ): Promise<{ samples: SensorSample[]; sampling_hz: number } | null> {
    await this.ensureReady();
    const { rows } = await this.pool.query(
      "SELECT samples_payload, sampling_hz FROM sensor_events WHERE incident_id=$1 ORDER BY created_at DESC LIMIT 1",
      [incidentId],
    );
    if (!rows[0]) return null;
    return {
      samples: (rows[0].samples_payload as SensorSample[]) ?? [],
      sampling_hz: Number(rows[0].sampling_hz),
    };
  }

  async hasOperatorAssignment(incidentId: string, ambulanceId: string): Promise<boolean> {
    await this.ensureReady();
    const { rows } = await this.pool.query(
      "SELECT id FROM ambulance_assignments WHERE incident_id=$1 AND ambulance_id=$2 LIMIT 1",
      [incidentId, ambulanceId],
    );
    return rows.length > 0;
  }

  async hasHospitalNotification(incidentId: string, hospitalId: string): Promise<boolean> {
    await this.ensureReady();
    const { rows } = await this.pool.query(
      "SELECT id FROM hospital_notifications WHERE incident_id=$1 AND hospital_id=$2 LIMIT 1",
      [incidentId, hospitalId],
    );
    return rows.length > 0;
  }

  async getIncidentDetail(id: string): Promise<IncidentDetailResponse | null> {
    const incident = await this.getIncidentById(id);
    if (!incident) return null;

    const predsRes = await this.pool.query(
      "SELECT * FROM ai_predictions WHERE incident_id=$1 ORDER BY created_at DESC",
      [id],
    );
    const assignRes = await this.pool.query(
      "SELECT * FROM ambulance_assignments WHERE incident_id=$1 ORDER BY assigned_at DESC",
      [id],
    );
    const ambRes = await this.pool.query("SELECT * FROM ambulances");
    const ambMap = new Map(ambRes.rows.map((r) => [String(r.id), this.mapAmbulanceRow(r)]));

    const hospNotifRes = await this.pool.query(
      `SELECT hn.*, h.name AS hospital_name FROM hospital_notifications hn
       LEFT JOIN hospitals h ON h.id = hn.hospital_id
       WHERE hn.incident_id=$1 ORDER BY hn.created_at DESC`,
      [id],
    );
    const timelineRes = await this.pool.query(
      "SELECT * FROM incident_timeline WHERE incident_id=$1 ORDER BY created_at ASC",
      [id],
    );

    return {
      incident,
      ai_predictions: predsRes.rows.map((r) => ({
        id: String(r.id),
        incident_id: (r.incident_id as string | null) ?? null,
        model_name: String(r.model_name),
        model_version: String(r.model_version),
        predicted_class: r.predicted_class as PredictionClass,
        confidence_score: Number(r.confidence_score),
        class_probabilities: (r.class_probabilities as Record<string, number>) ?? {},
        impact_gate_passed: Boolean(r.impact_gate_passed),
        consecutive_frames: Number(r.consecutive_frames),
        explanation_summary: String(r.explanation_summary),
        limitations_notice: String(r.limitations_notice),
        is_simulated: Boolean(r.is_simulated),
        created_at: toIso(r.created_at),
      })),
      assignments: assignRes.rows.map((r) => ({
        id: String(r.id),
        incident_id: String(r.incident_id),
        ambulance_id: String(r.ambulance_id),
        assigned_by: String(r.assigned_by),
        status: r.status as AssignmentStatus,
        routing_source: r.routing_source as "osrm" | "straight_line_fallback",
        estimated_distance_km: Number(r.estimated_distance_km),
        estimated_eta_minutes: Number(r.estimated_eta_minutes),
        route_geometry: (r.route_geometry as RouteGeometry | null) ?? null,
        is_estimate: Boolean(r.is_estimate),
        is_simulated: Boolean(r.is_simulated),
        assigned_at: toIso(r.assigned_at),
        arrived_at: toIsoOrNull(r.arrived_at),
        completed_at: toIsoOrNull(r.completed_at),
        ambulance: ambMap.get(String(r.ambulance_id)),
      })),
      hospital_notifications: hospNotifRes.rows.map((r) => ({
        id: String(r.id),
        incident_id: String(r.incident_id),
        hospital_id: String(r.hospital_id),
        sent_by: String(r.sent_by),
        status: r.status as NotificationStatus,
        estimated_arrival_minutes: r.estimated_arrival_minutes != null ? Number(r.estimated_arrival_minutes) : null,
        readiness_notes: (r.readiness_notes as string | null) ?? null,
        acknowledged_by: (r.acknowledged_by as string | null) ?? null,
        acknowledged_at: toIsoOrNull(r.acknowledged_at),
        is_simulated: Boolean(r.is_simulated),
        created_at: toIso(r.created_at),
        hospital_name: (r.hospital_name as string | undefined) ?? undefined,
      })),
      timeline: timelineRes.rows.map((r) => ({
        id: String(r.id),
        incident_id: String(r.incident_id),
        actor_id: (r.actor_id as string | null) ?? null,
        event_type: String(r.event_type),
        title: String(r.title),
        detail: (r.detail as string | null) ?? null,
        metadata: (r.metadata as Record<string, unknown> | null) ?? null,
        created_at: toIso(r.created_at),
      })),
    };
  }

  async updateIncidentStatus(
    id: string,
    status: IncidentStatus,
    actor: UserProfile,
    note?: string | null,
  ): Promise<Incident | null> {
    await this.ensureReady();
    const current = await this.getIncidentById(id);
    if (!current) return null;
    const { rows } = await this.pool.query(
      `UPDATE incidents SET status=$2, completed_at=CASE WHEN $2='completed' THEN NOW() ELSE completed_at END, updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [id, status],
    );
    const updated = this.mapIncidentRow(rows[0]);
    await this.pool.query(
      `INSERT INTO incident_timeline (incident_id, actor_id, event_type, title, detail)
       VALUES ($1,$2,'incident.status_updated',$3,$4)`,
      [id, actor.id, `Status updated to ${status}`, note || `Changed from ${current.status} to ${status}`],
    );
    await this.emit({
      event_type: "incident.updated",
      incident_id: updated.id,
      is_simulated: updated.is_simulated,
      payload: updated as unknown as Record<string, unknown>,
    });
    return updated;
  }

  async listAmbulances(operatorAmbulanceId?: string | null): Promise<Ambulance[]> {
    await this.ensureReady();
    if (operatorAmbulanceId === null) return [];
    const { rows } = operatorAmbulanceId
      ? await this.pool.query("SELECT * FROM ambulances WHERE id=$1 ORDER BY unit_code ASC", [operatorAmbulanceId])
      : await this.pool.query("SELECT * FROM ambulances ORDER BY unit_code ASC");
    return rows.map((r) => this.mapAmbulanceRow(r));
  }

  async listAvailableAmbulances(): Promise<Ambulance[]> {
    await this.ensureReady();
    const { rows } = await this.pool.query(
      "SELECT * FROM ambulances WHERE status='available' ORDER BY unit_code ASC",
    );
    return rows.map((r) => this.mapAmbulanceRow(r));
  }

  async getAmbulanceById(id: string): Promise<Ambulance | null> {
    await this.ensureReady();
    const { rows } = await this.pool.query("SELECT * FROM ambulances WHERE id=$1 LIMIT 1", [id]);
    return rows[0] ? this.mapAmbulanceRow(rows[0]) : null;
  }

  async assignAmbulance(input: {
    incident: Incident;
    ambulance: Ambulance;
    actor: UserProfile;
    routing_source: "osrm" | "straight_line_fallback";
    estimated_distance_km: number;
    estimated_eta_minutes: number;
    route_geometry: RouteGeometry | null;
  }): Promise<AmbulanceAssignment> {
    await this.ensureReady();
    const isSim = input.incident.is_simulated || input.ambulance.is_simulated;
    const { rows } = await this.pool.query(
      `INSERT INTO ambulance_assignments (
        incident_id, ambulance_id, assigned_by, status, routing_source,
        estimated_distance_km, estimated_eta_minutes, route_geometry, is_estimate, is_simulated
      ) VALUES ($1,$2,$3,'assigned',$4,$5,$6,$7::jsonb,TRUE,$8) RETURNING *`,
      [
        input.incident.id,
        input.ambulance.id,
        input.actor.id,
        input.routing_source,
        input.estimated_distance_km,
        input.estimated_eta_minutes,
        input.route_geometry ? JSON.stringify(input.route_geometry) : null,
        isSim,
      ],
    );
    const ambRes = await this.pool.query(
      "UPDATE ambulances SET status='assigned', updated_at=NOW() WHERE id=$1 RETURNING *",
      [input.ambulance.id],
    );
    await this.pool.query("UPDATE incidents SET status='ambulance_assigned', updated_at=NOW() WHERE id=$1", [
      input.incident.id,
    ]);
    await this.pool.query(
      `INSERT INTO incident_timeline (incident_id, actor_id, event_type, title, detail, metadata)
       VALUES ($1,$2,'ambulance.assigned',$3,$4,$5::jsonb)`,
      [
        input.incident.id,
        input.actor.id,
        `Ambulance ${input.ambulance.unit_code} assigned`,
        `Confirmed by coordinator ${input.actor.full_name}. Estimated ETA: ${input.estimated_eta_minutes} min (${input.routing_source}).`,
        JSON.stringify({ ambulance_id: input.ambulance.id, eta_minutes: input.estimated_eta_minutes }),
      ],
    );
    const r = rows[0];
    const out: AmbulanceAssignment = {
      id: String(r.id),
      incident_id: String(r.incident_id),
      ambulance_id: String(r.ambulance_id),
      assigned_by: String(r.assigned_by),
      status: r.status as AssignmentStatus,
      routing_source: r.routing_source as "osrm" | "straight_line_fallback",
      estimated_distance_km: Number(r.estimated_distance_km),
      estimated_eta_minutes: Number(r.estimated_eta_minutes),
      route_geometry: (r.route_geometry as RouteGeometry | null) ?? null,
      is_estimate: Boolean(r.is_estimate),
      is_simulated: Boolean(r.is_simulated),
      assigned_at: toIso(r.assigned_at),
      arrived_at: toIsoOrNull(r.arrived_at),
      completed_at: toIsoOrNull(r.completed_at),
      ambulance: ambRes.rows[0] ? this.mapAmbulanceRow(ambRes.rows[0]) : input.ambulance,
    };
    await this.emit({
      event_type: "ambulance.assigned",
      incident_id: input.incident.id,
      is_simulated: out.is_simulated,
      payload: out as unknown as Record<string, unknown>,
    });
    return out;
  }

  async updateAmbulanceStatus(
    ambulanceId: string,
    status: AmbulanceStatus,
    actor: UserProfile,
    incidentId?: string | null,
  ): Promise<{ ambulance: Ambulance; incident_id: string | null } | null> {
    await this.ensureReady();
    const existing = await this.getAmbulanceById(ambulanceId);
    if (!existing) return null;

    const assignRes = incidentId
      ? await this.pool.query(
          "SELECT * FROM ambulance_assignments WHERE ambulance_id=$1 AND incident_id=$2 LIMIT 1",
          [ambulanceId, incidentId],
        )
      : await this.pool.query(
          `SELECT * FROM ambulance_assignments
           WHERE ambulance_id=$1 AND status NOT IN ('completed','cancelled')
           ORDER BY assigned_at DESC LIMIT 1`,
          [ambulanceId],
        );

    const active = assignRes.rows[0];
    let finalAmbStatus: AmbulanceStatus = status;
    let incidentIdForEvent: string | null = null;
    const mapping: Partial<Record<AmbulanceStatus, [AssignmentStatus, IncidentStatus]>> = {
      en_route: ["en_route", "en_route"],
      arrived_at_incident: ["arrived_at_incident", "arrived"],
      transporting: ["transporting", "transporting"],
      completed: ["completed", "completed"],
    };

    if (active) {
      incidentIdForEvent = String(active.incident_id);
      const mapped = mapping[status];
      if (mapped) {
        if (status === "completed") finalAmbStatus = "available";
        await this.pool.query(
          `UPDATE ambulance_assignments SET status=$2,
             arrived_at=CASE WHEN $2='arrived_at_incident' THEN NOW() ELSE arrived_at END,
             completed_at=CASE WHEN $2='completed' THEN NOW() ELSE completed_at END,
             updated_at=NOW() WHERE id=$1`,
          [active.id, mapped[0]],
        );
        await this.pool.query(
          `UPDATE incidents SET status=$2,
             completed_at=CASE WHEN $2='completed' THEN NOW() ELSE completed_at END,
             updated_at=NOW() WHERE id=$1`,
          [active.incident_id, mapped[1]],
        );
      }
      await this.pool.query(
        `INSERT INTO incident_timeline (incident_id, actor_id, event_type, title, detail)
         VALUES ($1,$2,'ambulance.status_updated',$3,$4)`,
        [active.incident_id, actor.id, `Ambulance ${existing.unit_code}: ${status.replace(/_/g, " ")}`, `Updated by ${actor.full_name}`],
      );
    }

    const { rows } = await this.pool.query(
      "UPDATE ambulances SET status=$2, updated_at=NOW() WHERE id=$1 RETURNING *",
      [ambulanceId, finalAmbStatus],
    );
    const outAmb = this.mapAmbulanceRow(rows[0]);
    await this.emit({
      event_type: "ambulance.status_updated",
      incident_id: incidentIdForEvent,
      is_simulated: outAmb.is_simulated,
      payload: outAmb as unknown as Record<string, unknown>,
    });
    return { ambulance: outAmb, incident_id: incidentIdForEvent };
  }

  async updateAmbulanceLocation(ambulanceId: string, latitude: number, longitude: number): Promise<Ambulance | null> {
    await this.ensureReady();
    const { rows } = await this.pool.query(
      `UPDATE ambulances SET current_latitude=$2, current_longitude=$3, last_location_at=NOW(), updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [ambulanceId, latitude, longitude],
    );
    if (!rows[0]) return null;
    const outAmb = this.mapAmbulanceRow(rows[0]);
    await this.emit({
      event_type: "ambulance.location_updated",
      incident_id: null,
      is_simulated: outAmb.is_simulated,
      payload: outAmb as unknown as Record<string, unknown>,
    });
    return outAmb;
  }

  async listHospitals(): Promise<Hospital[]> {
    await this.ensureReady();
    const hospRes = await this.pool.query("SELECT * FROM hospitals ORDER BY name ASC");
    const capRes = await this.pool.query("SELECT * FROM hospital_capabilities");
    const capsByHospital = new Map<string, HospitalCapability[]>();
    for (const r of capRes.rows) {
      const cap = this.mapCapabilityRow(r);
      const list = capsByHospital.get(cap.hospital_id) ?? [];
      list.push(cap);
      capsByHospital.set(cap.hospital_id, list);
    }
    return hospRes.rows.map((r) => this.mapHospitalRow(r, capsByHospital.get(String(r.id)) ?? []));
  }

  async getHospitalById(id: string): Promise<Hospital | null> {
    await this.ensureReady();
    const { rows } = await this.pool.query("SELECT * FROM hospitals WHERE id=$1 LIMIT 1", [id]);
    if (!rows[0]) return null;
    const caps = await this.listHospitalCapabilities(id);
    return this.mapHospitalRow(rows[0], caps);
  }

  async listHospitalCapabilities(hospitalId: string): Promise<HospitalCapability[]> {
    await this.ensureReady();
    const { rows } = await this.pool.query(
      "SELECT * FROM hospital_capabilities WHERE hospital_id=$1 ORDER BY department_name ASC",
      [hospitalId],
    );
    return rows.map((r) => this.mapCapabilityRow(r));
  }

  async notifyHospital(input: {
    incident: Incident;
    hospital: Hospital;
    actor: UserProfile;
    estimated_arrival_minutes: number | null;
    readiness_notes: string | null;
  }): Promise<HospitalNotification> {
    await this.ensureReady();
    const isSim = input.incident.is_simulated || input.hospital.is_simulated;
    const { rows } = await this.pool.query(
      `INSERT INTO hospital_notifications (
        incident_id, hospital_id, sent_by, status, estimated_arrival_minutes, readiness_notes, is_simulated
      ) VALUES ($1,$2,$3,'sent',$4,$5,$6) RETURNING *`,
      [
        input.incident.id,
        input.hospital.id,
        input.actor.id,
        input.estimated_arrival_minutes,
        input.readiness_notes,
        isSim,
      ],
    );
    if (
      ["active_sos", "eoc_verified", "ambulance_assigned", "en_route", "transporting"].includes(
        input.incident.status,
      )
    ) {
      await this.pool.query("UPDATE incidents SET status='hospital_notified', updated_at=NOW() WHERE id=$1", [
        input.incident.id,
      ]);
    }
    await this.pool.query(
      `INSERT INTO incident_timeline (incident_id, actor_id, event_type, title, detail)
       VALUES ($1,$2,'hospital.notified',$3,$4)`,
      [
        input.incident.id,
        input.actor.id,
        `Hospital notified: ${input.hospital.name}`,
        `Estimated arrival: ${input.estimated_arrival_minutes ?? "TBD"} min`,
      ],
    );
    const r = rows[0];
    const out: HospitalNotification = {
      id: String(r.id),
      incident_id: String(r.incident_id),
      hospital_id: String(r.hospital_id),
      sent_by: String(r.sent_by),
      status: r.status as NotificationStatus,
      estimated_arrival_minutes: r.estimated_arrival_minutes != null ? Number(r.estimated_arrival_minutes) : null,
      readiness_notes: (r.readiness_notes as string | null) ?? null,
      acknowledged_by: (r.acknowledged_by as string | null) ?? null,
      acknowledged_at: toIsoOrNull(r.acknowledged_at),
      is_simulated: Boolean(r.is_simulated),
      created_at: toIso(r.created_at),
      hospital_name: input.hospital.name,
    };
    await this.emit({
      event_type: "hospital.notified",
      incident_id: input.incident.id,
      is_simulated: out.is_simulated,
      payload: out as unknown as Record<string, unknown>,
    });
    return out;
  }

  async listHospitalNotifications(user: UserProfile, hospitalId?: string | null): Promise<HospitalNotification[]> {
    await this.ensureReady();
    let rows;
    if (user.role === "hospital_staff") {
      if (!user.hospital_id) return [];
      rows = (
        await this.pool.query(
          `SELECT hn.*, h.name AS hospital_name FROM hospital_notifications hn
           LEFT JOIN hospitals h ON h.id = hn.hospital_id
           WHERE hn.hospital_id=$1 ORDER BY hn.created_at DESC`,
          [user.hospital_id],
        )
      ).rows;
    } else if (hospitalId) {
      rows = (
        await this.pool.query(
          `SELECT hn.*, h.name AS hospital_name FROM hospital_notifications hn
           LEFT JOIN hospitals h ON h.id = hn.hospital_id
           WHERE hn.hospital_id=$1 ORDER BY hn.created_at DESC`,
          [hospitalId],
        )
      ).rows;
    } else {
      rows = (
        await this.pool.query(
          `SELECT hn.*, h.name AS hospital_name FROM hospital_notifications hn
           LEFT JOIN hospitals h ON h.id = hn.hospital_id
           ORDER BY hn.created_at DESC`,
        )
      ).rows;
    }
    return rows.map((r) => ({
      id: String(r.id),
      incident_id: String(r.incident_id),
      hospital_id: String(r.hospital_id),
      sent_by: String(r.sent_by),
      status: r.status as NotificationStatus,
      estimated_arrival_minutes: r.estimated_arrival_minutes != null ? Number(r.estimated_arrival_minutes) : null,
      readiness_notes: (r.readiness_notes as string | null) ?? null,
      acknowledged_by: (r.acknowledged_by as string | null) ?? null,
      acknowledged_at: toIsoOrNull(r.acknowledged_at),
      is_simulated: Boolean(r.is_simulated),
      created_at: toIso(r.created_at),
      hospital_name: (r.hospital_name as string | undefined) ?? undefined,
    }));
  }

  async getHospitalNotificationById(id: string): Promise<HospitalNotification | null> {
    await this.ensureReady();
    const { rows } = await this.pool.query(
      `SELECT hn.*, h.name AS hospital_name FROM hospital_notifications hn
       LEFT JOIN hospitals h ON h.id = hn.hospital_id WHERE hn.id=$1 LIMIT 1`,
      [id],
    );
    const r = rows[0];
    if (!r) return null;
    return {
      id: String(r.id),
      incident_id: String(r.incident_id),
      hospital_id: String(r.hospital_id),
      sent_by: String(r.sent_by),
      status: r.status as NotificationStatus,
      estimated_arrival_minutes: r.estimated_arrival_minutes != null ? Number(r.estimated_arrival_minutes) : null,
      readiness_notes: (r.readiness_notes as string | null) ?? null,
      acknowledged_by: (r.acknowledged_by as string | null) ?? null,
      acknowledged_at: toIsoOrNull(r.acknowledged_at),
      is_simulated: Boolean(r.is_simulated),
      created_at: toIso(r.created_at),
      hospital_name: (r.hospital_name as string | undefined) ?? undefined,
    };
  }

  async acknowledgeHospitalNotification(
    id: string,
    actor: UserProfile,
    readinessNotes?: string | null,
  ): Promise<HospitalNotification | null> {
    await this.ensureReady();
    const existing = await this.getHospitalNotificationById(id);
    if (!existing) return null;
    const { rows } = await this.pool.query(
      `UPDATE hospital_notifications SET status='acknowledged', acknowledged_by=$2, acknowledged_at=NOW(),
         readiness_notes=COALESCE($3, readiness_notes), updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [id, actor.id, readinessNotes ?? null],
    );
    const r = rows[0];
    await this.pool.query(
      `INSERT INTO incident_timeline (incident_id, actor_id, event_type, title, detail)
       VALUES ($1,$2,'hospital.acknowledged',$3,$4)`,
      [
        existing.incident_id,
        actor.id,
        `Hospital acknowledged: ${existing.hospital_name ?? existing.hospital_id}`,
        readinessNotes || "Trauma team notified and preparing intake.",
      ],
    );
    const out: HospitalNotification = {
      id: String(r.id),
      incident_id: String(r.incident_id),
      hospital_id: String(r.hospital_id),
      sent_by: String(r.sent_by),
      status: r.status as NotificationStatus,
      estimated_arrival_minutes: r.estimated_arrival_minutes != null ? Number(r.estimated_arrival_minutes) : null,
      readiness_notes: (r.readiness_notes as string | null) ?? null,
      acknowledged_by: (r.acknowledged_by as string | null) ?? null,
      acknowledged_at: toIsoOrNull(r.acknowledged_at),
      is_simulated: Boolean(r.is_simulated),
      created_at: toIso(r.created_at),
      hospital_name: existing.hospital_name,
    };
    await this.emit({
      event_type: "hospital.acknowledged",
      incident_id: out.incident_id,
      is_simulated: out.is_simulated,
      payload: out as unknown as Record<string, unknown>,
    });
    return out;
  }

  async updateHospitalReadiness(
    id: string,
    patch: {
      capacity_status?: HospitalCapacityStatus;
      er_beds_available?: number | null;
      icu_beds_available?: number | null;
    },
  ): Promise<Hospital | null> {
    await this.ensureReady();
    const current = await this.getHospitalById(id);
    if (!current) return null;
    await this.pool.query(
      `UPDATE hospitals SET capacity_status=$2, er_beds_available=$3, icu_beds_available=$4,
         integration_status='self_reported', capacity_updated_at=NOW(), updated_at=NOW()
       WHERE id=$1`,
      [
        id,
        patch.capacity_status ?? current.capacity_status,
        patch.er_beds_available !== undefined ? patch.er_beds_available : current.er_beds_available,
        patch.icu_beds_available !== undefined ? patch.icu_beds_available : current.icu_beds_available,
      ],
    );
    return this.getHospitalById(id);
  }

  async registerDevice(
    userId: string,
    input: {
      platform: string;
      push_token: string;
      app_version?: string | null;
      sensor_capabilities?: Record<string, unknown> | null;
    },
  ): Promise<{ id: string; registered: true; updated: boolean }> {
    await this.ensureReady();
    const existing = await this.pool.query<{ id: string }>(
      "SELECT id FROM device_registrations WHERE user_id=$1 AND push_token=$2 LIMIT 1",
      [userId, input.push_token],
    );
    if (existing.rows[0]) {
      await this.pool.query(
        `UPDATE device_registrations SET last_seen_at=NOW(), app_version=$2, sensor_capabilities=$3::jsonb, is_active=TRUE
         WHERE id=$1`,
        [existing.rows[0].id, input.app_version ?? null, JSON.stringify(input.sensor_capabilities ?? null)],
      );
      return { id: existing.rows[0].id, registered: true, updated: true };
    }
    const { rows } = await this.pool.query<{ id: string }>(
      `INSERT INTO device_registrations (user_id, platform, push_token, app_version, sensor_capabilities)
       VALUES ($1,$2,$3,$4,$5::jsonb) RETURNING id`,
      [userId, input.platform, input.push_token, input.app_version ?? null, JSON.stringify(input.sensor_capabilities ?? null)],
    );
    return { id: rows[0].id, registered: true, updated: false };
  }

  async sendEmergencyNotification(input: {
    incident_id: string;
    channel: string;
    destination: string;
    recipient_contact_id?: string | null;
    recipient_profile_id?: string | null;
    is_simulated: boolean;
    payload: Record<string, unknown>;
  }) {
    await this.ensureReady();
    const status: NotificationStatus = input.is_simulated || isDemoModeEnabled() ? "suppressed_demo" : "sent";
    const { rows } = await this.pool.query(
      `INSERT INTO emergency_notifications (
        incident_id, recipient_profile_id, recipient_contact_id, channel, destination,
        status, payload, is_simulated, sent_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,NOW()) RETURNING *`,
      [
        input.incident_id,
        input.recipient_profile_id ?? null,
        input.recipient_contact_id ?? null,
        input.channel,
        input.destination,
        status,
        JSON.stringify(input.payload),
        input.is_simulated,
      ],
    );
    const r = rows[0];
    return {
      id: String(r.id),
      incident_id: String(r.incident_id),
      channel: String(r.channel),
      status: r.status as NotificationStatus,
      is_simulated: Boolean(r.is_simulated),
    };
  }

  async listNotificationHistory(user: UserProfile, incidentId?: string | null) {
    await this.ensureReady();
    const conds: string[] = [];
    const params: unknown[] = [];
    if (user.role !== "emergency_coordinator" && user.role !== "system_admin") {
      params.push(user.id);
      conds.push(`recipient_profile_id = $${params.length}`);
    }
    if (incidentId) {
      params.push(incidentId);
      conds.push(`incident_id = $${params.length}`);
    }
    const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
    const { rows } = await this.pool.query(
      `SELECT * FROM emergency_notifications ${where} ORDER BY created_at DESC`,
      params,
    );
    return rows.map((r) => ({
      id: String(r.id),
      incident_id: String(r.incident_id),
      channel: String(r.channel),
      destination: String(r.destination),
      status: r.status as NotificationStatus,
      retry_count: Number(r.retry_count),
      is_simulated: Boolean(r.is_simulated),
      created_at: toIso(r.created_at),
    }));
  }

  async retryEmergencyNotification(notificationId: string) {
    await this.ensureReady();
    const existing = await this.pool.query("SELECT * FROM emergency_notifications WHERE id=$1 LIMIT 1", [
      notificationId,
    ]);
    const row = existing.rows[0];
    if (!row) return null;
    const status: NotificationStatus = row.is_simulated || isDemoModeEnabled() ? "suppressed_demo" : "sent";
    const { rows } = await this.pool.query(
      `UPDATE emergency_notifications SET retry_count=retry_count+1, status=$2, sent_at=NOW()
       WHERE id=$1 RETURNING id, status, retry_count`,
      [notificationId, status],
    );
    return {
      id: String(rows[0].id),
      status: rows[0].status as NotificationStatus,
      retry_count: Number(rows[0].retry_count),
    };
  }

  async getAnalyticsRaw() {
    await this.ensureReady();
    const [incRes, assignRes, hospNotifRes, emergRes] = await Promise.all([
      this.pool.query("SELECT * FROM incidents"),
      this.pool.query("SELECT * FROM ambulance_assignments"),
      this.pool.query("SELECT * FROM hospital_notifications"),
      this.pool.query("SELECT status FROM emergency_notifications"),
    ]);
    return {
      incidents: incRes.rows.map((r) => this.mapIncidentRow(r)),
      assignments: assignRes.rows.map((r) => ({
        id: String(r.id),
        incident_id: String(r.incident_id),
        ambulance_id: String(r.ambulance_id),
        assigned_by: String(r.assigned_by),
        status: r.status as AssignmentStatus,
        routing_source: r.routing_source as "osrm" | "straight_line_fallback",
        estimated_distance_km: Number(r.estimated_distance_km),
        estimated_eta_minutes: Number(r.estimated_eta_minutes),
        route_geometry: (r.route_geometry as RouteGeometry | null) ?? null,
        is_estimate: Boolean(r.is_estimate),
        is_simulated: Boolean(r.is_simulated),
        assigned_at: toIso(r.assigned_at),
        arrived_at: toIsoOrNull(r.arrived_at),
        completed_at: toIsoOrNull(r.completed_at),
      })),
      hospital_notifications: hospNotifRes.rows.map((r) => ({
        id: String(r.id),
        incident_id: String(r.incident_id),
        hospital_id: String(r.hospital_id),
        sent_by: String(r.sent_by),
        status: r.status as NotificationStatus,
        estimated_arrival_minutes: r.estimated_arrival_minutes != null ? Number(r.estimated_arrival_minutes) : null,
        readiness_notes: (r.readiness_notes as string | null) ?? null,
        acknowledged_by: (r.acknowledged_by as string | null) ?? null,
        acknowledged_at: toIsoOrNull(r.acknowledged_at),
        is_simulated: Boolean(r.is_simulated),
        created_at: toIso(r.created_at),
      })),
      emergency_notifications: emergRes.rows.map((r) => ({ status: r.status as NotificationStatus })),
    };
  }

  async listAuditLogs(limit: number): Promise<AuditLogEntry[]> {
    await this.ensureReady();
    const { rows } = await this.pool.query("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT $1", [limit]);
    return rows.map((r) => ({
      id: String(r.id),
      actor_id: (r.actor_id as string | null) ?? null,
      actor_role: (r.actor_role as string | null) ?? null,
      action: String(r.action),
      resource_type: String(r.resource_type),
      resource_id: String(r.resource_id),
      before_state: (r.before_state as Record<string, unknown> | null) ?? null,
      after_state: (r.after_state as Record<string, unknown> | null) ?? null,
      created_at: toIso(r.created_at),
    }));
  }

  async recordAudit(input: {
    actor_id: string | null;
    actor_role: string | null;
    action: string;
    resource_type: string;
    resource_id: string;
    before_state?: Record<string, unknown> | null;
    after_state?: Record<string, unknown> | null;
  }): Promise<void> {
    await this.ensureReady();
    await this.pool.query(
      `INSERT INTO audit_logs (actor_id, actor_role, action, resource_type, resource_id, before_state, after_state)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)`,
      [
        input.actor_id,
        input.actor_role,
        input.action,
        input.resource_type,
        input.resource_id,
        input.before_state ? JSON.stringify(input.before_state) : null,
        input.after_state ? JSON.stringify(input.after_state) : null,
      ],
    );
  }

  async listEventsSince(since?: string | null): Promise<RealtimeEventEnvelope[]> {
    await this.ensureReady();
    const { rows } = since
      ? await this.pool.query(
          "SELECT * FROM realtime_events WHERE created_at > $1::timestamptz ORDER BY created_at ASC LIMIT 50",
          [since],
        )
      : await this.pool.query("SELECT * FROM realtime_events ORDER BY created_at DESC LIMIT 40");
    const mapped = rows.map((r) => ({
      event_type: r.event_type as RealtimeEventEnvelope["event_type"],
      incident_id: (r.incident_id as string | null) ?? null,
      is_simulated: Boolean(r.is_simulated),
      timestamp: toIso(r.created_at),
      payload: (r.payload as Record<string, unknown>) ?? {},
    }));
    return since ? mapped : mapped.reverse();
  }
}

export type RescueNetStore = MemoryStore | PostgresStore;

let cachedStore: RescueNetStore | null = null;
let cachedDbUrl: string | undefined;

export function getStore(): RescueNetStore {
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (cachedStore && cachedDbUrl === dbUrl) {
    return cachedStore;
  }
  cachedDbUrl = dbUrl;
  cachedStore = dbUrl ? new PostgresStore(dbUrl) : new MemoryStore();
  return cachedStore;
}

export function resetMemoryStoreForTests(): void {
  cachedStore = null;
  cachedDbUrl = undefined;
}
