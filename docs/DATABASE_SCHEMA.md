# RescueNet AI — Database Schema & Entity-Relationship Architecture

> **Phase 2 Deliverable** | PostgreSQL / Supabase relational schema with UUID primary keys, validated enums, foreign keys, indexes, timestamps, and Row Level Security (RLS).

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    profiles ||--o{ emergency_contacts : has
    profiles ||--o{ vehicles : owns
    profiles ||--o{ device_registrations : registers
    profiles ||--o{ incidents : reports
    profiles ||--o| ambulance_operators : operates_as

    incidents ||--o{ sensor_events : captures
    incidents ||--o{ ai_predictions : evaluated_by
    incidents ||--o{ ambulance_assignments : assigned_to
    incidents ||--o{ hospital_notifications : notifies
    incidents ||--o{ emergency_notifications : alerts
    incidents ||--o{ incident_timeline : logs

    ambulances ||--o{ ambulance_operators : staffed_by
    ambulances ||--o{ ambulance_assignments : dispatched_on

    hospitals ||--o{ hospital_capabilities : declares
    hospitals ||--o{ hospital_notifications : receives
    hospitals ||--o{ profiles : employs_staff
```

---

## 2. Validated Enums

- `user_role`: `citizen`, `ambulance_operator`, `hospital_staff`, `emergency_coordinator`, `system_admin`
- `incident_status`: `detected_pending_confirmation`, `dismissed_safe`, `active_sos`, `eoc_verified`, `ambulance_assigned`, `en_route`, `arrived`, `transporting`, `hospital_notified`, `completed`, `cancelled`
- `detection_source`: `ai_sensor`, `manual_sos`, `coordinator_manual`, `demo_simulation`
- `incident_severity`: `low`, `moderate`, `high`, `critical`, `unknown`
- `ambulance_status`: `available`, `assigned`, `en_route`, `arrived_at_incident`, `transporting`, `completed`, `unavailable`
- `assignment_status`: `recommended`, `assigned`, `accepted`, `en_route`, `arrived_at_incident`, `transporting`, `completed`, `cancelled`
- `hospital_integration_status`: `verified`, `self_reported`, `stale`, `not_connected`
- `hospital_capacity_status`: `accepting`, `limited`, `diverting`, `unknown`
- `notification_status`: `pending`, `sent`, `delivered`, `acknowledged`, `failed`, `suppressed_demo`
- `prediction_class`: `normal_movement`, `sudden_braking`, `rough_road_impact`, `possible_collision`

---

## 3. Core Tables (16 Tables)

1. **`profiles`** (`id` UUID PK, `email` UNIQUE, `full_name`, `phone`, `role` `user_role`, `hospital_id` FK nullable, `blood_type`, `medical_notes`, `is_active`, `is_simulated`, `created_at`, `updated_at`)
2. **`emergency_contacts`** (`id` UUID PK, `user_id` FK -> `profiles`, `name`, `phone`, `relationship`, `priority_order`, `is_simulated`, `created_at`) — unique `(user_id, phone)`
3. **`vehicles`** (`id` UUID PK, `user_id` FK -> `profiles`, `vehicle_type`, `make_model`, `plate_number`, `color`, `is_primary`, `created_at`)
4. **`device_registrations`** (`id` UUID PK, `user_id` FK -> `profiles`, `platform`, `push_token`, `app_version`, `sensor_capabilities` JSONB, `last_seen_at`, `is_active`, `created_at`) — unique `(user_id, push_token)`
5. **`incidents`** (`id` UUID PK, `reporter_id` FK -> `profiles`, `idempotency_key` UNIQUE, `status` `incident_status`, `severity` `incident_severity`, `detection_source` `detection_source`, `latitude`, `longitude`, `location_accuracy_m`, `location_label`, `description`, `is_simulated`, `confirmed_at`, `completed_at`, `created_at`, `updated_at`)
6. **`sensor_events`** (`id` UUID PK, `incident_id` FK -> `incidents` nullable, `user_id` FK -> `profiles`, `device_id` FK nullable, `sampling_hz`, `window_size`, `peak_linear_accel_mss`, `max_gyro_rps`, `gps_speed_mps`, `samples_payload` JSONB, `captured_at`, `created_at`)
7. **`ai_predictions`** (`id` UUID PK, `incident_id` FK -> `incidents` nullable, `sensor_event_id` FK -> `sensor_events` nullable, `model_name`, `model_version`, `predicted_class` `prediction_class`, `confidence_score`, `class_probabilities` JSONB, `impact_gate_passed`, `consecutive_frames`, `explanation_summary`, `limitations_notice`, `is_simulated`, `created_at`)
8. **`hospitals`** (`id` UUID PK, `name`, `address`, `city`, `latitude`, `longitude`, `contact_phone`, `contact_email`, `integration_status` `hospital_integration_status`, `capacity_status` `hospital_capacity_status`, `er_beds_total`, `er_beds_available`, `icu_beds_total`, `icu_beds_available`, `capacity_updated_at`, `is_simulated`, `created_at`, `updated_at`)
9. **`hospital_capabilities`** (`id` UUID PK, `hospital_id` FK -> `hospitals`, `department_name`, `trauma_level`, `specialists_available` JSONB, `declared_equipment` JSONB, `is_available`, `updated_at`) — unique `(hospital_id, department_name)`
10. **`ambulances`** (`id` UUID PK, `hospital_id` FK -> `hospitals` nullable, `unit_code` UNIQUE, `vehicle_type`, `status` `ambulance_status`, `current_latitude`, `current_longitude`, `last_location_at`, `equipment_summary` JSONB, `is_simulated`, `created_at`, `updated_at`)
11. **`ambulance_operators`** (`id` UUID PK, `profile_id` UNIQUE FK -> `profiles`, `ambulance_id` FK -> `ambulances`, `license_number`, `on_duty`, `shift_label`, `created_at`)
12. **`ambulance_assignments`** (`id` UUID PK, `incident_id` FK -> `incidents`, `ambulance_id` FK -> `ambulances`, `assigned_by` FK -> `profiles`, `status` `assignment_status`, `routing_source`, `estimated_distance_km`, `estimated_eta_minutes`, `route_geometry` JSONB, `is_estimate`, `is_simulated`, `assigned_at`, `arrived_at`, `completed_at`, `updated_at`)
13. **`hospital_notifications`** (`id` UUID PK, `incident_id` FK -> `incidents`, `hospital_id` FK -> `hospitals`, `sent_by` FK -> `profiles`, `status` `notification_status`, `estimated_arrival_minutes`, `readiness_notes`, `acknowledged_by` FK -> `profiles` nullable, `acknowledged_at`, `is_simulated`, `created_at`, `updated_at`)
14. **`emergency_notifications`** (`id` UUID PK, `incident_id` FK -> `incidents`, `recipient_profile_id` FK nullable, `recipient_contact_id` FK nullable, `channel`, `destination`, `status` `notification_status`, `payload` JSONB, `retry_count`, `last_error`, `is_simulated`, `sent_at`, `created_at`)
15. **`incident_timeline`** (`id` UUID PK, `incident_id` FK -> `incidents`, `actor_id` FK -> `profiles` nullable, `event_type`, `title`, `detail`, `metadata` JSONB, `created_at`)
16. **`audit_logs`** (`id` UUID PK, `actor_id` FK -> `profiles` nullable, `actor_role`, `action`, `resource_type`, `resource_id`, `before_state` JSONB, `after_state` JSONB, `ip_address`, `created_at`)

---

## 4. Row Level Security (RLS) Strategy

All 16 tables enable `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`.
- Helper functions `public.current_app_role()` and `public.current_hospital_id()` derive from `auth.uid()` / JWT claims.
- **Citizens** can only read/write their own `profiles`, `emergency_contacts`, `vehicles`, `device_registrations`, `incidents` (where `reporter_id = auth.uid()`), and related `sensor_events`, `ai_predictions`, `incident_timeline`.
- **Ambulance Operators** can read assigned `incidents` and update status/location only on their own `ambulances` and `ambulance_assignments`.
- **Hospital Staff** can read `incidents` for which their `hospital_id` has a `hospital_notifications` row, acknowledge those notifications, and update their own `hospitals` / `hospital_capabilities` capacity records.
- **Emergency Coordinators** have read/coordinate access to operational tables (`incidents`, `ambulances`, `hospitals`, `hospital_notifications`, `ambulance_assignments`, `incident_timeline`), but cannot alter system roles or `audit_logs`.
- **System Administrators** have full read/write access and read access to `audit_logs`.
- `audit_logs` and `incident_timeline` are append-only for non-admin roles.
