import type {
  Ambulance,
  AmbulanceAssignment,
  AmbulanceRecommendation,
  AmbulanceStatus,
  AuditLogEntry,
  AuthTokens,
  DetectCrashRequest,
  DetectCrashResponse,
  EmergencyContact,
  Hospital,
  HospitalNotification,
  HospitalRecommendation,
  Incident,
  IncidentDetailResponse,
  IncidentStatus,
  UserProfile,
} from "@rescuenet/shared-types";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ClientConfig {
  baseUrl: string;
  getToken?: () => Promise<string | null> | string | null;
}

export class RescueNetClient {
  private readonly baseUrl: string;
  private readonly getToken?: () => Promise<string | null> | string | null;

  constructor(config: ClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.getToken = config.getToken;
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
    idempotencyKey?: string,
  ): Promise<T> {
    const headers = new Headers(init.headers);
    if (!headers.has("Content-Type") && init.body) {
      headers.set("Content-Type", "application/json");
    }
    if (idempotencyKey) {
      headers.set("Idempotency-Key", idempotencyKey);
    }
    if (this.getToken) {
      const token = await this.getToken();
      if (token) headers.set("Authorization", `Bearer ${token}`);
    }

    const res = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;

    if (!res.ok) {
      const err = data?.error ?? data;
      throw new ApiError(
        res.status,
        err?.code ?? "HTTP_ERROR",
        err?.message ?? err?.detail ?? res.statusText,
        err?.details,
      );
    }
    return data as T;
  }

  // Auth
  login(email: string, password: string) {
    return this.request<AuthTokens>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  }

  register(payload: { email: string; password: string; full_name: string; phone?: string }) {
    return this.request<AuthTokens>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  me() {
    return this.request<UserProfile>("/api/v1/auth/me");
  }

  updateProfile(payload: Partial<Pick<UserProfile, "full_name" | "phone" | "blood_type" | "medical_notes">>) {
    return this.request<UserProfile>("/api/v1/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  listEmergencyContacts() {
    return this.request<EmergencyContact[]>("/api/v1/auth/emergency-contacts");
  }

  addEmergencyContact(payload: { name: string; phone: string; relationship: string; priority_order?: number }) {
    return this.request<EmergencyContact>("/api/v1/auth/emergency-contacts", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  deleteEmergencyContact(contactId: string) {
    return this.request<{ deleted: boolean }>(`/api/v1/auth/emergency-contacts/${contactId}`, {
      method: "DELETE",
    });
  }

  // AI
  detectCrash(payload: DetectCrashRequest) {
    return this.request<DetectCrashResponse>("/api/v1/ai/detect", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  aiHealth() {
    return this.request<Record<string, unknown>>("/api/v1/ai/health");
  }

  // Incidents
  createIncident(payload: Record<string, unknown>, idempotencyKey?: string) {
    return this.request<Incident>(
      "/api/v1/incidents",
      { method: "POST", body: JSON.stringify(payload) },
      idempotencyKey,
    );
  }

  listIncidents(params?: { status?: IncidentStatus; is_simulated?: boolean; search?: string }) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.is_simulated !== undefined) qs.set("is_simulated", String(params.is_simulated));
    if (params?.search) qs.set("search", params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request<Incident[]>(`/api/v1/incidents${suffix}`);
  }

  getIncidentDetail(incidentId: string) {
    return this.request<IncidentDetailResponse>(`/api/v1/incidents/${incidentId}`);
  }

  updateIncidentStatus(incidentId: string, status: IncidentStatus, note?: string) {
    return this.request<Incident>(`/api/v1/incidents/${incidentId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status, note }),
    });
  }

  // Ambulances
  listAmbulances() {
    return this.request<Ambulance[]>("/api/v1/ambulances");
  }

  recommendAmbulances(incidentId: string) {
    return this.request<AmbulanceRecommendation[]>(
      `/api/v1/ambulances/recommend?incident_id=${encodeURIComponent(incidentId)}`,
    );
  }

  assignAmbulance(
    payload: {
      incident_id: string;
      ambulance_id: string;
      routing_source?: "osrm" | "straight_line_fallback";
      estimated_distance_km?: number;
      estimated_eta_minutes?: number;
    },
    idempotencyKey?: string,
  ) {
    return this.request<AmbulanceAssignment>(
      "/api/v1/ambulances/assign",
      { method: "POST", body: JSON.stringify(payload) },
      idempotencyKey,
    );
  }

  updateAmbulanceStatus(ambulanceId: string, status: AmbulanceStatus, incidentId?: string) {
    return this.request<Ambulance>(`/api/v1/ambulances/${ambulanceId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status, incident_id: incidentId }),
    });
  }

  updateAmbulanceLocation(ambulanceId: string, latitude: number, longitude: number) {
    return this.request<Ambulance>(`/api/v1/ambulances/${ambulanceId}/location`, {
      method: "PATCH",
      body: JSON.stringify({ latitude, longitude }),
    });
  }

  // Hospitals
  listHospitals() {
    return this.request<Hospital[]>("/api/v1/hospitals");
  }

  recommendHospitals(incidentId: string, requiredCapability?: string) {
    const qs = new URLSearchParams({ incident_id: incidentId });
    if (requiredCapability) qs.set("required_capability", requiredCapability);
    return this.request<HospitalRecommendation[]>(`/api/v1/hospitals/recommend?${qs.toString()}`);
  }

  notifyHospital(
    payload: { incident_id: string; hospital_id: string; estimated_arrival_minutes?: number | null; readiness_notes?: string | null },
    idempotencyKey?: string,
  ) {
    return this.request<HospitalNotification>(
      "/api/v1/hospitals/notify",
      { method: "POST", body: JSON.stringify(payload) },
      idempotencyKey,
    );
  }

  listHospitalNotifications(hospitalId?: string) {
    const qs = hospitalId ? `?hospital_id=${encodeURIComponent(hospitalId)}` : "";
    return this.request<HospitalNotification[]>(`/api/v1/hospitals/notifications${qs}`);
  }

  acknowledgeHospitalNotification(notificationId: string, readinessNotes?: string) {
    return this.request<HospitalNotification>(
      `/api/v1/hospitals/notifications/${notificationId}/ack`,
      {
        method: "POST",
        body: JSON.stringify({ readiness_notes: readinessNotes }),
      },
    );
  }

  updateHospitalReadiness(
    hospitalId: string,
    payload: {
      capacity_status?: "accepting" | "limited" | "diverting" | "unknown";
      er_beds_available?: number | null;
      icu_beds_available?: number | null;
    },
  ) {
    return this.request<Hospital>(`/api/v1/hospitals/${hospitalId}/readiness`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  // Analytics & Admin
  getAnalyticsOverview() {
    return this.request<Record<string, unknown>>("/api/v1/analytics/overview");
  }

  listAuditLogs(limit = 50) {
    return this.request<AuditLogEntry[]>(`/api/v1/admin/audit-logs?limit=${limit}`);
  }

  listUsers() {
    return this.request<UserProfile[]>("/api/v1/admin/users");
  }

  updateUserRole(userId: string, role: UserProfile["role"]) {
    return this.request<UserProfile>(`/api/v1/admin/users/${userId}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    });
  }
}
