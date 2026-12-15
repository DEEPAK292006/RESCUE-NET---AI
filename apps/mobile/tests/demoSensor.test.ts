import { describe, expect, it } from "vitest";
import { createIncidentSchema, sensorSampleSchema } from "@rescuenet/validation";

describe("Mobile Demo Sensor Payload Contract", () => {
  it("validates 60-sample motorcycle crash window shape", () => {
    const samples = Array.from({ length: 60 }, (_, i) => ({
      t_ms: i * 50,
      accel_x: i >= 26 && i <= 31 ? 32.5 : 0.35,
      accel_y: i >= 26 && i <= 31 ? -19.2 : 0.18,
      accel_z: 9.81 + (i >= 26 && i <= 31 ? 22.0 : 0.08),
      gyro_x: i >= 26 && i <= 31 ? 3.8 : 0.04,
      gyro_y: i >= 26 && i <= 31 ? 2.6 : 0.03,
      gyro_z: i >= 26 && i <= 31 ? -2.2 : 0.02,
      speed_mps: i < 26 ? 17.5 : 1.0,
    }));

    for (const s of samples) {
      expect(sensorSampleSchema.safeParse(s).success).toBe(true);
    }

    const inc = createIncidentSchema.safeParse({
      detection_source: "demo_simulation",
      severity: "critical",
      latitude: 37.4685,
      longitude: -122.192,
      location_label: "[SIMULATED] Skyline Blvd",
      is_simulated: true,
      samples,
    });
    expect(inc.success).toBe(true);
  });
});
