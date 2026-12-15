-- RescueNet AI — Row Level Security (RLS) Policies
-- Enforces role-based and ownership-based access at the PostgreSQL layer.

CREATE OR REPLACE FUNCTION public.current_app_role() RETURNS TEXT AS $$
  SELECT COALESCE(
    (SELECT role::TEXT FROM public.profiles WHERE id = auth.uid()),
    auth.jwt() ->> 'app_role',
    'citizen'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.current_hospital_id() RETURNS UUID AS $$
  SELECT hospital_id FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- Enable RLS across all 16 core tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE device_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE sensor_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE hospitals ENABLE ROW LEVEL SECURITY;
ALTER TABLE hospital_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE ambulances ENABLE ROW LEVEL SECURITY;
ALTER TABLE ambulance_operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE ambulance_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE hospital_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE incident_timeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_records ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY profiles_self_or_coord_read ON profiles
  FOR SELECT USING (
    id = auth.uid()
    OR public.current_app_role() IN ('emergency_coordinator', 'system_admin')
  );
CREATE POLICY profiles_self_update ON profiles
  FOR UPDATE USING (id = auth.uid() OR public.current_app_role() = 'system_admin')
  WITH CHECK (
    (id = auth.uid() AND role::TEXT = public.current_app_role())
    OR public.current_app_role() = 'system_admin'
  );

-- Emergency Contacts, Vehicles, Devices (Owner or Admin/Coordinator read)
CREATE POLICY contacts_owner_all ON emergency_contacts
  FOR ALL USING (user_id = auth.uid() OR public.current_app_role() IN ('emergency_coordinator', 'system_admin'))
  WITH CHECK (user_id = auth.uid() OR public.current_app_role() = 'system_admin');

CREATE POLICY vehicles_owner_all ON vehicles
  FOR ALL USING (user_id = auth.uid() OR public.current_app_role() = 'system_admin')
  WITH CHECK (user_id = auth.uid() OR public.current_app_role() = 'system_admin');

CREATE POLICY devices_owner_all ON device_registrations
  FOR ALL USING (user_id = auth.uid() OR public.current_app_role() = 'system_admin')
  WITH CHECK (user_id = auth.uid() OR public.current_app_role() = 'system_admin');

-- Incidents
CREATE POLICY incidents_scoped_select ON incidents
  FOR SELECT USING (
    reporter_id = auth.uid()
    OR public.current_app_role() IN ('emergency_coordinator', 'system_admin')
    OR EXISTS (
      SELECT 1 FROM ambulance_assignments aa
      JOIN ambulance_operators ao ON ao.ambulance_id = aa.ambulance_id
      WHERE aa.incident_id = incidents.id AND ao.profile_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM hospital_notifications hn
      WHERE hn.incident_id = incidents.id AND hn.hospital_id = public.current_hospital_id()
    )
  );

CREATE POLICY incidents_citizen_insert ON incidents
  FOR INSERT WITH CHECK (
    reporter_id = auth.uid()
    OR public.current_app_role() IN ('emergency_coordinator', 'system_admin')
  );

CREATE POLICY incidents_coord_update ON incidents
  FOR UPDATE USING (
    public.current_app_role() IN ('emergency_coordinator', 'system_admin')
    OR (reporter_id = auth.uid() AND status IN ('detected_pending_confirmation', 'active_sos'))
  );

-- Sensor Events & AI Predictions
CREATE POLICY sensor_events_scoped_select ON sensor_events
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.current_app_role() IN ('emergency_coordinator', 'system_admin')
  );
CREATE POLICY sensor_events_owner_insert ON sensor_events
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.current_app_role() IN ('emergency_coordinator', 'system_admin'));

CREATE POLICY ai_predictions_scoped_select ON ai_predictions
  FOR SELECT USING (
    public.current_app_role() IN ('emergency_coordinator', 'system_admin')
    OR EXISTS (SELECT 1 FROM incidents i WHERE i.id = ai_predictions.incident_id AND i.reporter_id = auth.uid())
  );

-- Hospitals & Capabilities
CREATE POLICY hospitals_authenticated_read ON hospitals
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY hospitals_staff_or_admin_update ON hospitals
  FOR UPDATE USING (
    public.current_app_role() = 'system_admin'
    OR (public.current_app_role() = 'hospital_staff' AND id = public.current_hospital_id())
  );

CREATE POLICY hospital_caps_authenticated_read ON hospital_capabilities
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY hospital_caps_staff_or_admin_write ON hospital_capabilities
  FOR ALL USING (
    public.current_app_role() = 'system_admin'
    OR (public.current_app_role() = 'hospital_staff' AND hospital_id = public.current_hospital_id())
  );

-- Ambulances & Assignments
CREATE POLICY ambulances_read ON ambulances
  FOR SELECT USING (
    public.current_app_role() IN ('emergency_coordinator', 'system_admin')
    OR EXISTS (SELECT 1 FROM ambulance_operators ao WHERE ao.ambulance_id = ambulances.id AND ao.profile_id = auth.uid())
  );
CREATE POLICY ambulances_operator_update ON ambulances
  FOR UPDATE USING (
    public.current_app_role() IN ('emergency_coordinator', 'system_admin')
    OR EXISTS (SELECT 1 FROM ambulance_operators ao WHERE ao.ambulance_id = ambulances.id AND ao.profile_id = auth.uid())
  );

CREATE POLICY assignments_read ON ambulance_assignments
  FOR SELECT USING (
    public.current_app_role() IN ('emergency_coordinator', 'system_admin')
    OR EXISTS (SELECT 1 FROM ambulance_operators ao WHERE ao.ambulance_id = ambulance_assignments.ambulance_id AND ao.profile_id = auth.uid())
    OR EXISTS (SELECT 1 FROM incidents i WHERE i.id = ambulance_assignments.incident_id AND i.reporter_id = auth.uid())
  );
CREATE POLICY assignments_coord_write ON ambulance_assignments
  FOR INSERT WITH CHECK (public.current_app_role() IN ('emergency_coordinator', 'system_admin'));

-- Hospital Notifications
CREATE POLICY hospital_notif_read ON hospital_notifications
  FOR SELECT USING (
    public.current_app_role() IN ('emergency_coordinator', 'system_admin')
    OR (public.current_app_role() = 'hospital_staff' AND hospital_id = public.current_hospital_id())
  );
CREATE POLICY hospital_notif_ack_update ON hospital_notifications
  FOR UPDATE USING (
    public.current_app_role() = 'system_admin'
    OR (public.current_app_role() = 'hospital_staff' AND hospital_id = public.current_hospital_id())
  );

-- Emergency Notifications, Timeline, Audit
CREATE POLICY emergency_notif_read ON emergency_notifications
  FOR SELECT USING (
    public.current_app_role() IN ('emergency_coordinator', 'system_admin')
    OR recipient_profile_id = auth.uid()
  );

CREATE POLICY timeline_read ON incident_timeline
  FOR SELECT USING (
    public.current_app_role() IN ('emergency_coordinator', 'system_admin')
    OR EXISTS (SELECT 1 FROM incidents i WHERE i.id = incident_timeline.incident_id AND i.reporter_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM hospital_notifications hn
      WHERE hn.incident_id = incident_timeline.incident_id AND hn.hospital_id = public.current_hospital_id()
    )
  );

CREATE POLICY audit_logs_admin_only ON audit_logs
  FOR SELECT USING (public.current_app_role() = 'system_admin');
