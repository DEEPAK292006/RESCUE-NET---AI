import { Accelerometer, Gyroscope } from "expo-sensors";
import * as Location from "expo-location";
import type { SensorSample } from "@rescuenet/shared-types";

/**
 * Safe simulated rural motorcycle crash recording for Demo Mode (60 samples @ 20 Hz).
 * Never alters real device sensors; strictly labelled is_simulated = true on escalation.
 */
export function buildDemoMotorcycleCrashWindow(): {
  samples: SensorSample[];
  gps: { latitude: number; longitude: number; accuracyM: number; speedMps: number };
} {
  const samples: SensorSample[] = [];
  for (let i = 0; i < 60; i++) {
    const isImpact = i >= 26 && i <= 31;
    samples.push({
      t_ms: i * 50,
      accel_x: isImpact ? 32.5 - (i - 26) * 3.1 : 0.35,
      accel_y: isImpact ? -19.2 : 0.18,
      accel_z: 9.81 + (isImpact ? 22.0 : 0.08),
      gyro_x: isImpact ? 3.8 : 0.04,
      gyro_y: isImpact ? 2.6 : 0.03,
      gyro_z: isImpact ? -2.2 : 0.02,
      speed_mps: i < 26 ? 17.5 : Math.max(0, 17.5 - (i - 26) * 2.8),
    });
  }
  return {
    samples,
    gps: {
      latitude: 37.4685,
      longitude: -122.192,
      accuracyM: 6.0,
      speedMps: 1.2,
    },
  };
}

export async function requestForegroundSensorAndLocationPermissions(): Promise<{
  sensorGranted: boolean;
  gpsGranted: boolean;
}> {
  const accelPerm = await Accelerometer.requestPermissionsAsync().catch(() => ({ granted: true }));
  const locPerm = await Location.requestForegroundPermissionsAsync();
  return {
    sensorGranted: Boolean(accelPerm.granted),
    gpsGranted: locPerm.status === "granted",
  };
}

export async function startForegroundImuMonitor(options: {
  intervalMs?: number;
  onWindowReady: (samples: SensorSample[], peakLinAccel: number, achievedHz: number) => void;
}): Promise<() => void> {
  const intervalMs = options.intervalMs ?? 50; // 20 Hz battery-conscious rate
  Accelerometer.setUpdateInterval(intervalMs);
  Gyroscope.setUpdateInterval(intervalMs);

  let latestAccel = { x: 0, y: 0, z: 9.81 };
  let latestGyro = { x: 0, y: 0, z: 0 };
  const buffer: SensorSample[] = [];
  const startMs = Date.now();
  let lastWindowEmitMs = 0;

  const gyroSub = Gyroscope.addListener((g) => {
    latestGyro = g;
  });

  const accelSub = Accelerometer.addListener((a) => {
    // expo-sensors returns g-units on iOS/Android; convert to m/s^2
    latestAccel = { x: a.x * 9.80665, y: a.y * 9.80665, z: a.z * 9.80665 };
    const now = Date.now();
    buffer.push({
      t_ms: now - startMs,
      accel_x: latestAccel.x,
      accel_y: latestAccel.y,
      accel_z: latestAccel.z,
      gyro_x: latestGyro.x,
      gyro_y: latestGyro.y,
      gyro_z: latestGyro.z,
      speed_mps: null,
    });
    if (buffer.length > 60) buffer.shift();

    if (buffer.length === 60 && now - lastWindowEmitMs >= 500) {
      lastWindowEmitMs = now;
      const peakLin = buffer.reduce((max, s) => {
        const mag = Math.sqrt(s.accel_x ** 2 + s.accel_y ** 2 + (s.accel_z - 9.80665) ** 2);
        return mag > max ? mag : max;
      }, 0);
      const elapsedS = Math.max(0.1, (buffer[59].t_ms - buffer[0].t_ms) / 1000);
      const achievedHz = Number((59 / elapsedS).toFixed(1));
      options.onWindowReady([...buffer], peakLin, achievedHz);
    }
  });

  return () => {
    accelSub.remove();
    gyroSub.remove();
  };
}
