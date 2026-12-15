-- RescueNet AI — Initial PostgreSQL / Supabase Migration
-- Creates validated enums, 16 core tables, UUID primary keys, foreign keys, indexes, and constraints.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Validated Enums
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM (
    'citizen',
    'ambulance_operator',
    'hospital_staff',
    'emergency_coordinator',
    'system_admin'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE incident_status AS ENUM (
    'detected_pending_confirmation',
    'dismissed_safe',
    'active_sos',
    'eoc_verified',
    'ambulance_assigned',
    'en_route',
    'arrived',
    'transporting',
    'hospital_notified',
    'completed',
    'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE detection_source AS ENUM (
    'ai_sensor',
    'manual_sos',
    'coordinator_manual',
    'demo_simulation'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE incident_severity AS ENUM ('low', 'moderate', 'high', 'critical', 'unknown');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ambulance_status AS ENUM (
    'available',
    'assigned',
    'en_route',
    'arrived_at_incident',
    'transporting',
    'completed',
    'unavailable'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE assignment_status AS ENUM (
    'recommended',
    'assigned',
    'accepted',
    'en_route',
    'arrived_at_incident',
    'transporting',
    'completed',
    'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE hospital_integration_status AS ENUM (
    'verified',
    'self_reported',
    'stale',
    'not_connected'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE hospital_capacity_status AS ENUM (
    'accepting',
    'limited',
    'diverting',
    'unknown'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE notification_status AS ENUM (
    'pending',
    'sent',
    'delivered',
    'acknowledged',
    'failed',
    'suppressed_demo'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE prediction_class AS ENUM (
    'normal_movement',
    'sudden_braking',
    'rough_road_impact',
    'possible_collision'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Hospitals (referenced by profiles and ambulances)
CREATE TABLE IF NOT EXISTS hospitals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  address TEXT NOT NULL,
  city VARCHAR(120) NOT NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  contact_phone VARCHAR(32) NOT NULL,
  contact_email VARCHAR(255),
  integration_status hospital_integration_status NOT NULL DEFAULT 'not_connected',
  capacity_status hospital_capacity_status NOT NULL DEFAULT 'unknown',
  er_beds_total INTEGER CHECK (er_beds_total IS NULL OR er_beds_total >= 0),
  er_beds_available INTEGER CHECK (er_beds_available IS NULL OR er_beds_available >= 0),
  icu_beds_total INTEGER CHECK (icu_beds_total IS NULL OR icu_beds_total >= 0),
  icu_beds_available INTEGER CHECK (icu_beds_available IS NULL OR icu_beds_available >= 0),
  capacity_updated_at TIMESTAMPTZ,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_hospitals_status ON hospitals (integration_status, capacity_status);
CREATE INDEX IF NOT EXISTS idx_hospitals_location ON hospitals (latitude, longitude);

-- 3. Profiles
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  phone VARCHAR(32),
  role user_role NOT NULL DEFAULT 'citizen',
  hospital_id UUID REFERENCES hospitals(id) ON DELETE SET NULL,
  blood_type VARCHAR(8),
  medical_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles (role);

-- 4. Emergency Contacts
CREATE TABLE IF NOT EXISTS emergency_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(32) NOT NULL,
  relationship VARCHAR(64) NOT NULL,
  priority_order INTEGER NOT NULL DEFAULT 1 CHECK (priority_order BETWEEN 1 AND 10),
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, phone)
);
CREATE INDEX IF NOT EXISTS idx_emergency_contacts_user ON emergency_contacts (user_id);

-- 5. Vehicles
CREATE TABLE IF NOT EXISTS vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  vehicle_type VARCHAR(40) NOT NULL,
  make_model VARCHAR(120),
  plate_number VARCHAR(32),
  color VARCHAR(40),
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vehicles_user ON vehicles (user_id);

-- 6. Device Registrations
CREATE TABLE IF NOT EXISTS device_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  platform VARCHAR(24) NOT NULL,
  push_token VARCHAR(255) NOT NULL,
  app_version VARCHAR(32),
  sensor_capabilities JSONB,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, push_token)
);

-- 7. Incidents
CREATE TABLE IF NOT EXISTS incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  idempotency_key VARCHAR(128) UNIQUE,
  status incident_status NOT NULL DEFAULT 'active_sos',
  severity incident_severity NOT NULL DEFAULT 'high',
  detection_source detection_source NOT NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  location_accuracy_m DOUBLE PRECISION,
  location_label VARCHAR(255),
  description TEXT,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  confirmed_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_incidents_status_created ON incidents (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_reporter ON incidents (reporter_id);

-- 8. Sensor Events
CREATE TABLE IF NOT EXISTS sensor_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID REFERENCES incidents(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  device_id UUID REFERENCES device_registrations(id) ON DELETE SET NULL,
  sampling_hz DOUBLE PRECISION NOT NULL,
  window_size INTEGER NOT NULL,
  peak_linear_accel_mss DOUBLE PRECISION NOT NULL,
  max_gyro_rps DOUBLE PRECISION NOT NULL DEFAULT 0,
  gps_speed_mps DOUBLE PRECISION,
  samples_payload JSONB NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sensor_events_incident ON sensor_events (incident_id);

-- 9. AI Predictions
CREATE TABLE IF NOT EXISTS ai_predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID REFERENCES incidents(id) ON DELETE CASCADE,
  sensor_event_id UUID REFERENCES sensor_events(id) ON DELETE SET NULL,
  model_name VARCHAR(120) NOT NULL,
  model_version VARCHAR(64) NOT NULL,
  predicted_class prediction_class NOT NULL,
  confidence_score DOUBLE PRECISION NOT NULL CHECK (confidence_score BETWEEN 0 AND 1),
  class_probabilities JSONB NOT NULL,
  impact_gate_passed BOOLEAN NOT NULL,
  consecutive_frames INTEGER NOT NULL DEFAULT 1,
  explanation_summary TEXT NOT NULL,
  limitations_notice TEXT NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_predictions_incident ON ai_predictions (incident_id);

-- 10. Hospital Capabilities
CREATE TABLE IF NOT EXISTS hospital_capabilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  department_name VARCHAR(120) NOT NULL,
  trauma_level VARCHAR(32),
  specialists_available JSONB NOT NULL DEFAULT '[]'::jsonb,
  declared_equipment JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (hospital_id, department_name)
);

-- 11. Ambulances
CREATE TABLE IF NOT EXISTS ambulances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id UUID REFERENCES hospitals(id) ON DELETE SET NULL,
  unit_code VARCHAR(40) NOT NULL UNIQUE,
  vehicle_type VARCHAR(64) NOT NULL DEFAULT 'ALS',
  status ambulance_status NOT NULL DEFAULT 'available',
  current_latitude DOUBLE PRECISION CHECK (current_latitude IS NULL OR current_latitude BETWEEN -90 AND 90),
  current_longitude DOUBLE PRECISION CHECK (current_longitude IS NULL OR current_longitude BETWEEN -180 AND 180),
  last_location_at TIMESTAMPTZ,
  equipment_summary JSONB,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ambulances_status ON ambulances (status);

-- 12. Ambulance Operators
CREATE TABLE IF NOT EXISTS ambulance_operators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE CASCADE,
  license_number VARCHAR(64) NOT NULL,
  on_duty BOOLEAN NOT NULL DEFAULT TRUE,
  shift_label VARCHAR(40),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Ambulance Assignments
CREATE TABLE IF NOT EXISTS ambulance_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE RESTRICT,
  assigned_by UUID NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  status assignment_status NOT NULL DEFAULT 'assigned',
  routing_source VARCHAR(40) NOT NULL DEFAULT 'osrm',
  estimated_distance_km DOUBLE PRECISION NOT NULL,
  estimated_eta_minutes INTEGER NOT NULL,
  route_geometry JSONB,
  is_estimate BOOLEAN NOT NULL DEFAULT TRUE,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  arrived_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_assignments_incident ON ambulance_assignments (incident_id);
CREATE INDEX IF NOT EXISTS idx_assignments_ambulance ON ambulance_assignments (ambulance_id);

-- 14. Hospital Notifications
CREATE TABLE IF NOT EXISTS hospital_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  sent_by UUID NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  status notification_status NOT NULL DEFAULT 'sent',
  estimated_arrival_minutes INTEGER,
  readiness_notes TEXT,
  acknowledged_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_hospital_notif_hospital ON hospital_notifications (hospital_id, status);

-- 15. Emergency Notifications
CREATE TABLE IF NOT EXISTS emergency_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  recipient_profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  recipient_contact_id UUID REFERENCES emergency_contacts(id) ON DELETE SET NULL,
  channel VARCHAR(32) NOT NULL,
  destination VARCHAR(255) NOT NULL,
  status notification_status NOT NULL DEFAULT 'pending',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_emergency_notif_incident ON emergency_notifications (incident_id);

-- 16. Incident Timeline & Audit Logs
CREATE TABLE IF NOT EXISTS incident_timeline (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  event_type VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  detail TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_timeline_incident_time ON incident_timeline (incident_id, created_at ASC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  actor_role VARCHAR(40),
  action VARCHAR(80) NOT NULL,
  resource_type VARCHAR(80) NOT NULL,
  resource_id VARCHAR(120) NOT NULL,
  before_state JSONB,
  after_state JSONB,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_time ON audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS idempotency_records (
  key VARCHAR(128) PRIMARY KEY,
  endpoint VARCHAR(128) NOT NULL,
  actor_id UUID NOT NULL,
  response_status INTEGER NOT NULL,
  response_body JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
