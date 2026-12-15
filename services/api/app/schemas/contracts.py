from datetime import datetime
from typing import Any, Literal

from app.db.models import (
    AmbulanceStatus,
    AssignmentStatus,
    DetectionSource,
    HospitalCapacityStatus,
    HospitalIntegrationStatus,
    IncidentSeverity,
    IncidentStatus,
    NotificationStatus,
    PredictionClass,
    UserRole,
)
from pydantic import BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=24)


class RefreshRequest(BaseModel):
    refresh_token: str


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=24)
    blood_type: str | None = Field(default=None, max_length=8)
    medical_notes: str | None = Field(default=None, max_length=1000)


class UserProfileOut(BaseModel):
    id: str
    email: str
    full_name: str
    phone: str | None
    role: UserRole
    hospital_id: str | None
    ambulance_id: str | None = None
    blood_type: str | None = None
    medical_notes: str | None = None
    is_active: bool
    is_simulated: bool
    created_at: datetime
    updated_at: datetime


class AuthTokensOut(BaseModel):
    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserProfileOut


class EmergencyContactIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=7, max_length=24)
    relationship: str = Field(min_length=1, max_length=50)
    priority_order: int = Field(default=1, ge=1, le=5)


class EmergencyContactOut(BaseModel):
    id: str
    user_id: str
    name: str
    phone: str
    relationship: str
    priority_order: int
    is_simulated: bool
    created_at: datetime


class SensorSampleIn(BaseModel):
    t_ms: float = Field(ge=0)
    accel_x: float = Field(ge=-250, le=250)
    accel_y: float = Field(ge=-250, le=250)
    accel_z: float = Field(ge=-250, le=250)
    gyro_x: float | None = Field(default=None, ge=-60, le=60)
    gyro_y: float | None = Field(default=None, ge=-60, le=60)
    gyro_z: float | None = Field(default=None, ge=-60, le=60)
    speed_mps: float | None = Field(default=None, ge=0, le=120)


class DetectCrashRequest(BaseModel):
    samples: list[SensorSampleIn] = Field(min_length=10, max_length=300)
    sampling_hz: float = Field(default=20.0, gt=0, le=1000)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    is_simulated: bool = False


class DetectCrashResponse(BaseModel):
    predicted_class: PredictionClass
    confidence_score: float
    class_probabilities: dict[PredictionClass, float]
    peak_linear_accel_mss: float
    max_gyro_rps: float
    impact_gate_passed: bool
    stationary_suppressed: bool
    requires_confirmation: bool
    model_name: str
    model_version: str
    explanation_summary: str
    limitations_notice: str


class CreateIncidentRequest(BaseModel):
    detection_source: DetectionSource
    severity: IncidentSeverity = IncidentSeverity.HIGH
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    location_accuracy_m: float | None = Field(default=None, ge=0)
    location_label: str | None = Field(default=None, max_length=255)
    description: str | None = Field(default=None, max_length=1000)
    is_simulated: bool = False
    samples: list[SensorSampleIn] | None = Field(default=None, max_length=300)
    sampling_hz: float = Field(default=20.0, gt=0, le=1000)


class UpdateIncidentStatusRequest(BaseModel):
    status: IncidentStatus
    note: str | None = Field(default=None, max_length=500)


class IncidentOut(BaseModel):
    id: str
    reporter_id: str
    idempotency_key: str | None
    status: IncidentStatus
    severity: IncidentSeverity
    detection_source: DetectionSource
    latitude: float
    longitude: float
    location_accuracy_m: float | None
    location_label: str | None
    description: str | None
    is_simulated: bool
    confirmed_at: datetime | None
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class IncidentTimelineOut(BaseModel):
    id: str
    incident_id: str
    actor_id: str | None
    event_type: str
    title: str
    detail: str | None
    metadata: dict[str, Any] | None
    created_at: datetime


class AiPredictionOut(BaseModel):
    id: str
    incident_id: str | None
    model_name: str
    model_version: str
    predicted_class: PredictionClass
    confidence_score: float
    class_probabilities: dict[str, float]
    impact_gate_passed: bool
    consecutive_frames: int
    explanation_summary: str
    limitations_notice: str
    is_simulated: bool
    created_at: datetime


class AmbulanceOut(BaseModel):
    id: str
    hospital_id: str | None
    unit_code: str
    vehicle_type: str
    status: AmbulanceStatus
    current_latitude: float | None
    current_longitude: float | None
    last_location_at: datetime | None
    equipment_summary: dict[str, Any] | None
    is_simulated: bool
    updated_at: datetime


class RouteGeometryOut(BaseModel):
    type: Literal["LineString"] = "LineString"
    coordinates: list[list[float]]


class AmbulanceRecommendationOut(BaseModel):
    ambulance: AmbulanceOut
    routing_source: Literal["osrm", "straight_line_fallback"]
    estimated_distance_km: float
    estimated_eta_minutes: int
    route_geometry: RouteGeometryOut | None
    is_estimate: Literal[True] = True
    suitability_notes: list[str]


class AssignAmbulanceRequest(BaseModel):
    incident_id: str
    ambulance_id: str
    routing_source: Literal["osrm", "straight_line_fallback"] | None = None
    estimated_distance_km: float | None = Field(default=None, ge=0)
    estimated_eta_minutes: int | None = Field(default=None, ge=0)


class AmbulanceAssignmentOut(BaseModel):
    id: str
    incident_id: str
    ambulance_id: str
    assigned_by: str
    status: AssignmentStatus
    routing_source: str
    estimated_distance_km: float
    estimated_eta_minutes: int
    route_geometry: dict[str, Any] | None
    is_estimate: bool
    is_simulated: bool
    assigned_at: datetime
    arrived_at: datetime | None
    completed_at: datetime | None
    ambulance: AmbulanceOut | None = None


class UpdateAmbulanceStatusRequest(BaseModel):
    status: AmbulanceStatus
    incident_id: str | None = None


class UpdateAmbulanceLocationRequest(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class HospitalCapabilityOut(BaseModel):
    id: str
    hospital_id: str
    department_name: str
    trauma_level: str | None
    specialists_available: list[str]
    declared_equipment: list[str]
    is_available: bool
    updated_at: datetime


class HospitalOut(BaseModel):
    id: str
    name: str
    address: str
    city: str
    latitude: float
    longitude: float
    contact_phone: str
    contact_email: str | None
    integration_status: HospitalIntegrationStatus
    capacity_status: HospitalCapacityStatus
    er_beds_total: int | None
    er_beds_available: int | None
    icu_beds_total: int | None
    icu_beds_available: int | None
    capacity_updated_at: datetime | None
    display_capacity_label: str
    is_simulated: bool
    capabilities: list[HospitalCapabilityOut] = []


class HospitalRecommendationOut(BaseModel):
    hospital: HospitalOut
    score: float
    routing_source: Literal["osrm", "straight_line_fallback"]
    estimated_distance_km: float
    estimated_eta_minutes: int
    route_geometry: RouteGeometryOut | None
    is_estimate: Literal[True] = True
    reasons: list[str]
    caveats: list[str]


class NotifyHospitalRequest(BaseModel):
    incident_id: str
    hospital_id: str
    estimated_arrival_minutes: int | None = Field(default=None, ge=0)
    readiness_notes: str | None = Field(default=None, max_length=500)


class AcknowledgeHospitalRequest(BaseModel):
    readiness_notes: str | None = Field(default=None, max_length=500)


class UpdateHospitalReadinessRequest(BaseModel):
    capacity_status: HospitalCapacityStatus | None = None
    er_beds_available: int | None = Field(default=None, ge=0)
    icu_beds_available: int | None = Field(default=None, ge=0)


class HospitalNotificationOut(BaseModel):
    id: str
    incident_id: str
    hospital_id: str
    sent_by: str
    status: NotificationStatus
    estimated_arrival_minutes: int | None
    readiness_notes: str | None
    acknowledged_by: str | None
    acknowledged_at: datetime | None
    is_simulated: bool
    created_at: datetime
    hospital_name: str | None = None


class IncidentDetailOut(BaseModel):
    incident: IncidentOut
    ai_predictions: list[AiPredictionOut]
    assignments: list[AmbulanceAssignmentOut]
    hospital_notifications: list[HospitalNotificationOut]
    timeline: list[IncidentTimelineOut]


class RegisterDeviceRequest(BaseModel):
    platform: str = Field(max_length=24)
    push_token: str = Field(min_length=4, max_length=255)
    app_version: str | None = Field(default=None, max_length=32)
    sensor_capabilities: dict[str, Any] | None = None


class SendNotificationRequest(BaseModel):
    incident_id: str
    channel: Literal["push", "sms", "in_app"] = "push"
    destination: str = Field(min_length=3, max_length=255)
    message: str = Field(min_length=1, max_length=500)


class UpdateRoleRequest(BaseModel):
    role: UserRole


class AuditLogOut(BaseModel):
    id: str
    actor_id: str | None
    actor_role: str | None
    action: str
    resource_type: str
    resource_id: str
    before_state: dict[str, Any] | None
    after_state: dict[str, Any] | None
    created_at: datetime
