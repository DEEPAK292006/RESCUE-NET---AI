-- RescueNet AI — Demo Mode Seed Data (ALL ENTITIES MARKED is_simulated = TRUE)
-- Password for all demo accounts when seeded via Python seed helper: DemoPass123!
-- Note: Do NOT treat simulated hospitals or ambulances as live clinical availability.

INSERT INTO hospitals (
  id, name, address, city, latitude, longitude, contact_phone, contact_email,
  integration_status, capacity_status, er_beds_total, er_beds_available,
  icu_beds_total, icu_beds_available, capacity_updated_at, is_simulated
) VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    '[SIMULATED] Valley Regional Trauma Center',
    '420 Foothill Pkwy, Rural Sector North',
    'Demo County',
    37.4848, -122.1484,
    '+1-555-0101', 'trauma@demo.rescuenet.example.com',
    'verified', 'accepting', 16, 6, 8, 3, NOW(), TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    '[SIMULATED] St. Jude Community Hospital',
    '88 Oak Creek Rd, Demo County',
    'Demo County',
    37.4419, -122.1430,
    '+1-555-0102', 'community@demo.rescuenet.example.com',
    'not_connected', 'unknown', NULL, NULL, NULL, NULL, NULL, TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    '[SIMULATED] Meridian Medical Center',
    '1200 Ridgeway Blvd, Demo County',
    'Demo County',
    37.5082, -122.2211,
    '+1-555-0103', 'meridian@demo.rescuenet.example.com',
    'self_reported', 'limited', 12, 2, 4, 1, NOW() - INTERVAL '2 hours', TRUE
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO hospital_capabilities (
  hospital_id, department_name, trauma_level, specialists_available, declared_equipment, is_available
) VALUES
  ('11111111-1111-4111-8111-111111111101', 'Trauma & Orthopedics', 'Level I (Simulated)', '["Trauma Surgeon", "Orthopedic Surgeon"]', '["CT Scanner", "Blood Bank", "Ventilators"]', TRUE),
  ('11111111-1111-4111-8111-111111111101', 'Emergency Medicine', 'Level I (Simulated)', '["Emergency Physician"]', '["Defibrillator", "Ultrasound"]', TRUE),
  ('11111111-1111-4111-8111-111111111102', 'General Emergency', 'Unverified', '[]', '[]', FALSE),
  ('11111111-1111-4111-8111-111111111103', 'Neuro & Trauma', 'Level II (Simulated)', '["Neurosurgeon"]', '["CT Scanner"]', TRUE)
ON CONFLICT (hospital_id, department_name) DO NOTHING;

INSERT INTO ambulances (
  id, hospital_id, unit_code, vehicle_type, status, current_latitude, current_longitude, last_location_at, equipment_summary, is_simulated
) VALUES
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111101',
    'SIM-AMB-01', 'ALS Trauma Unit', 'available', 37.4720, -122.1750, NOW(),
    '{"oxygen": true, "aed": true, "spinal_board": true, "simulated": true}'::jsonb, TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111103',
    'SIM-AMB-02', 'BLS Response Unit', 'available', 37.5010, -122.2100, NOW(),
    '{"oxygen": true, "aed": true, "simulated": true}'::jsonb, TRUE
  )
ON CONFLICT (id) DO NOTHING;
