import { z } from "zod";

export const userRoleSchema = z.enum([
  "citizen",
  "ambulance_operator",
  "hospital_staff",
  "emergency_coordinator",
  "system_admin",
]);

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export const registerSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/[A-Z]/, "Include at least one uppercase letter")
    .regex(/[0-9]/, "Include at least one number"),
  full_name: z.string().min(2, "Full name is required").max(120),
  phone: z.string().min(7, "Enter a valid phone number").max(24).optional(),
});

export const emergencyContactSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  phone: z.string().min(7, "Valid phone number required").max(24),
  relationship: z.string().min(1, "Relationship is required").max(50),
  priority_order: z.number().int().min(1).max(5).default(1),
});

export const sensorSampleSchema = z.object({
  t_ms: z.number().finite().nonnegative(),
  accel_x: z.number().finite().min(-250).max(250),
  accel_y: z.number().finite().min(-250).max(250),
  accel_z: z.number().finite().min(-250).max(250),
  gyro_x: z.number().finite().min(-60).max(60).nullable().optional(),
  gyro_y: z.number().finite().min(-60).max(60).nullable().optional(),
  gyro_z: z.number().finite().min(-60).max(60).nullable().optional(),
  speed_mps: z.number().finite().min(0).max(120).nullable().optional(),
});

export const createIncidentSchema = z.object({
  detection_source: z.enum(["ai_sensor", "manual_sos", "coordinator_manual", "demo_simulation"]),
  severity: z.enum(["low", "moderate", "high", "critical", "unknown"]).default("high"),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  location_accuracy_m: z.number().finite().nonnegative().nullable().optional(),
  location_label: z.string().max(200).nullable().optional(),
  description: z.string().max(1000).nullable().optional(),
  is_simulated: z.boolean().default(false),
  samples: z.array(sensorSampleSchema).max(300).optional(),
});

export const ambulanceStatusSchema = z.enum([
  "available",
  "assigned",
  "en_route",
  "arrived_at_incident",
  "transporting",
  "completed",
  "unavailable",
]);

export const assignAmbulanceSchema = z.object({
  incident_id: z.string().uuid(),
  ambulance_id: z.string().uuid(),
  routing_source: z.enum(["osrm", "straight_line_fallback"]).default("osrm"),
  estimated_distance_km: z.number().finite().nonnegative(),
  estimated_eta_minutes: z.number().int().nonnegative(),
});

export const notifyHospitalSchema = z.object({
  incident_id: z.string().uuid(),
  hospital_id: z.string().uuid(),
  estimated_arrival_minutes: z.number().int().nonnegative().nullable().optional(),
  readiness_notes: z.string().max(500).nullable().optional(),
});
