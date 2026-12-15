import { describe, expect, it } from "vitest";
import { createIncidentSchema, loginSchema, sensorSampleSchema } from "@rescuenet/validation";

describe("Shared Zod Validation Contracts", () => {
  it("validates valid login credentials", () => {
    const parsed = loginSchema.safeParse({
      email: "coordinator@demo.rescuenet.example.com",
      password: "DemoPass123!",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects out-of-range coordinates on incident creation", () => {
    const bad = createIncidentSchema.safeParse({
      detection_source: "manual_sos",
      severity: "critical",
      latitude: 145.0,
      longitude: -122.0,
      is_simulated: true,
    });
    expect(bad.success).toBe(false);
  });

  it("rejects non-finite sensor readings", () => {
    const bad = sensorSampleSchema.safeParse({
      t_ms: 0,
      accel_x: Number.NaN,
      accel_y: 0,
      accel_z: 9.81,
    });
    expect(bad.success).toBe(false);
  });
});
