export type UserRole =
  | "citizen"
  | "ambulance_operator"
  | "hospital_staff"
  | "emergency_coordinator"
  | "system_admin";

export type IncidentStatus =
  | "detected_pending_confirmation"
  | "dismissed_safe"
  | "active_sos"
  | "eoc_verified"
  | "ambulance_assigned"
  | "en_route"
  | "arrived"
  | "transporting"
  | "hospital_notified"
  | "completed"
  | "cancelled";

export type DetectionSource =
  | "ai_sensor"
  | "manual_sos"
  | "coordinator_manual"
  | "demo_simulation";

export type IncidentSeverity = "low" | "moderate" | "high" | "critical" | "unknown";

export type AmbulanceStatus =
  | "available"
  | "assigned"
  | "en_route"
  | "arrived_at_incident"
  | "transporting"
  | "completed"
  | "unavailable";

export type AssignmentStatus =
  | "recommended"
  | "assigned"
  | "accepted"
  | "en_route"
  | "arrived_at_incident"
  | "transporting"
  | "completed"
  | "cancelled";

export type HospitalIntegrationStatus =
  | "verified"
  | "self_reported"
  | "stale"
  | "not_connected";

export type HospitalCapacityStatus = "accepting" | "limited" | "diverting" | "unknown";

export type NotificationStatus =
  | "pending"
  | "sent"
  | "delivered"
  | "acknowledged"
  | "failed"
  | "suppressed_demo";

export type PredictionClass =
  | "normal_movement"
  | "sudden_braking"
  | "rough_road_impact"
  | "possible_collision";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  hospital_id: string | null;
  ambulance_id: string | null;
  blood_type: string | null;
  medical_notes: string | null;
  is_active: boolean;
  is_simulated: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmergencyContact {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  relationship: string;
  priority_order: number;
  is_simulated: boolean;
  created_at: string;
}

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
  token_type: "bearer";
  expires_in: number;
  user: UserProfile;
}

export interface SensorSample {
  t_ms: number;
  accel_x: number;
  accel_y: number;
  accel_z: number;
  gyro_x?: number | null;
  gyro_y?: number | null;
  gyro_z?: number | null;
  speed_mps?: number | null;
}

export interface DetectCrashRequest {
  samples: SensorSample[];
  sampling_hz: number;
  latitude?: number | null;
  longitude?: number | null;
  is_simulated?: boolean;
}

export interface DetectCrashResponse {
  predicted_class: PredictionClass;
  confidence_score: number;
  class_probabilities: Record<PredictionClass, number>;
  peak_linear_accel_mss: number;
  max_gyro_rps: number;
  impact_gate_passed: boolean;
  stationary_suppressed: boolean;
  requires_confirmation: boolean;
  model_name: string;
  model_version: string;
  explanation_summary: string;
  limitations_notice: string;
}

export interface Incident {
  id: string;
  reporter_id: string;
  idempotency_key: string | null;
  status: IncidentStatus;
  severity: IncidentSeverity;
  detection_source: DetectionSource;
  latitude: number;
  longitude: number;
  location_accuracy_m: number | null;
  location_label: string | null;
  description: string | null;
  is_simulated: boolean;
  confirmed_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface IncidentTimelineEntry {
  id: string;
  incident_id: string;
  actor_id: string | null;
  event_type: string;
  title: string;
  detail: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface AiPredictionRecord {
  id: string;
  incident_id: string | null;
  model_name: string;
  model_version: string;
  predicted_class: PredictionClass;
  confidence_score: number;
  class_probabilities: Record<string, number>;
  impact_gate_passed: boolean;
  consecutive_frames: number;
  explanation_summary: string;
  limitations_notice: string;
  is_simulated: boolean;
  created_at: string;
}

export interface Ambulance {
  id: string;
  hospital_id: string | null;
  unit_code: string;
  vehicle_type: string;
  status: AmbulanceStatus;
  current_latitude: number | null;
  current_longitude: number | null;
  last_location_at: string | null;
  equipment_summary: Record<string, unknown> | null;
  is_simulated: boolean;
  updated_at: string;
}

export interface RouteGeometry {
  type: "LineString";
  coordinates: [number, number][];
}

export interface AmbulanceRecommendation {
  ambulance: Ambulance;
  routing_source: "osrm" | "straight_line_fallback";
  estimated_distance_km: number;
  estimated_eta_minutes: number;
  route_geometry: RouteGeometry | null;
  is_estimate: true;
  suitability_notes: string[];
}

export interface AmbulanceAssignment {
  id: string;
  incident_id: string;
  ambulance_id: string;
  assigned_by: string;
  status: AssignmentStatus;
  routing_source: "osrm" | "straight_line_fallback";
  estimated_distance_km: number;
  estimated_eta_minutes: number;
  route_geometry: RouteGeometry | null;
  is_estimate: boolean;
  is_simulated: boolean;
  assigned_at: string;
  arrived_at: string | null;
  completed_at: string | null;
  ambulance?: Ambulance;
}

export interface HospitalCapability {
  id: string;
  hospital_id: string;
  department_name: string;
  trauma_level: string | null;
  specialists_available: string[];
  declared_equipment: string[];
  is_available: boolean;
  updated_at: string;
}

export interface Hospital {
  id: string;
  name: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  contact_phone: string;
  contact_email: string | null;
  integration_status: HospitalIntegrationStatus;
  capacity_status: HospitalCapacityStatus;
  er_beds_total: number | null;
  er_beds_available: number | null;
  icu_beds_total: number | null;
  icu_beds_available: number | null;
  capacity_updated_at: string | null;
  display_capacity_label: string;
  is_simulated: boolean;
  capabilities?: HospitalCapability[];
}

export interface HospitalRecommendation {
  hospital: Hospital;
  score: number;
  routing_source: "osrm" | "straight_line_fallback";
  estimated_distance_km: number;
  estimated_eta_minutes: number;
  route_geometry: RouteGeometry | null;
  is_estimate: true;
  reasons: string[];
  caveats: string[];
}

export interface HospitalNotification {
  id: string;
  incident_id: string;
  hospital_id: string;
  sent_by: string;
  status: NotificationStatus;
  estimated_arrival_minutes: number | null;
  readiness_notes: string | null;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  is_simulated: boolean;
  created_at: string;
  hospital_name?: string;
}

export interface IncidentDetailResponse {
  incident: Incident;
  ai_predictions: AiPredictionRecord[];
  assignments: AmbulanceAssignment[];
  hospital_notifications: HospitalNotification[];
  timeline: IncidentTimelineEntry[];
}

export interface AuditLogEntry {
  id: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  resource_type: string;
  resource_id: string;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  created_at: string;
}

export interface RealtimeEventEnvelope<T = Record<string, unknown>> {
  event_type:
    | "incident.created"
    | "incident.updated"
    | "ambulance.assigned"
    | "ambulance.status_updated"
    | "ambulance.location_updated"
    | "hospital.notified"
    | "hospital.acknowledged"
    | "notification.updated";
  incident_id: string | null;
  is_simulated: boolean;
  timestamp: string;
  payload: T;
}
