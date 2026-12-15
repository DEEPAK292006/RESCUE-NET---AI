import { create } from "zustand";
import type { DetectCrashResponse, SensorSample } from "@rescuenet/shared-types";

export interface GpsReading {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  speedMps: number | null;
  updatedAt: string;
}

interface MonitorState {
  monitoringActive: boolean;
  demoMode: boolean;
  sensorPermissionGranted: boolean;
  gpsPermissionGranted: boolean;
  notificationsGranted: boolean;
  achievedHz: number;
  sampleCount: number;
  peakLinearAccelMss: number;
  latestSamples: SensorSample[];
  latestGps: GpsReading | null;
  lastPrediction: DetectCrashResponse | null;
  countdownActive: boolean;
  countdownSeconds: number;
  pendingAlertSamples: SensorSample[];
  pendingAlertTimestamp: string | null;
  offlineQueueCount: number;

  setDemoMode: (v: boolean) => void;
  setCountdownSeconds: (s: number) => void;
  setPermissions: (p: { sensor?: boolean; gps?: boolean; notifications?: boolean }) => void;
  setMonitoringActive: (v: boolean) => void;
  updateTelemetry: (t: {
    achievedHz: number;
    sampleCount: number;
    peakLinearAccelMss: number;
    latestSamples: SensorSample[];
  }) => void;
  setGps: (gps: GpsReading) => void;
  setPrediction: (pred: DetectCrashResponse) => void;
  triggerConfirmation: (samples: SensorSample[], pred: DetectCrashResponse) => void;
  clearConfirmation: () => void;
  setOfflineQueueCount: (n: number) => void;
}

export const useMonitorStore = create<MonitorState>((set) => ({
  monitoringActive: false,
  demoMode: true,
  sensorPermissionGranted: false,
  gpsPermissionGranted: false,
  notificationsGranted: false,
  achievedHz: 0,
  sampleCount: 0,
  peakLinearAccelMss: 0,
  latestSamples: [],
  latestGps: null,
  lastPrediction: null,
  countdownActive: false,
  countdownSeconds: 10,
  pendingAlertSamples: [],
  pendingAlertTimestamp: null,
  offlineQueueCount: 0,

  setDemoMode: (demoMode) => set({ demoMode }),
  setCountdownSeconds: (countdownSeconds) => set({ countdownSeconds }),
  setPermissions: (p) =>
    set((s) => ({
      sensorPermissionGranted: p.sensor ?? s.sensorPermissionGranted,
      gpsPermissionGranted: p.gps ?? s.gpsPermissionGranted,
      notificationsGranted: p.notifications ?? s.notificationsGranted,
    })),
  setMonitoringActive: (monitoringActive) =>
    set((s) => ({
      monitoringActive,
      achievedHz: monitoringActive ? s.achievedHz : 0,
    })),
  updateTelemetry: (t) => set(t),
  setGps: (latestGps) => set({ latestGps }),
  setPrediction: (lastPrediction) => set({ lastPrediction }),
  triggerConfirmation: (samples, pred) =>
    set({
      countdownActive: true,
      pendingAlertSamples: samples,
      lastPrediction: pred,
      pendingAlertTimestamp: new Date().toISOString(),
    }),
  clearConfirmation: () =>
    set({
      countdownActive: false,
      pendingAlertSamples: [],
      pendingAlertTimestamp: null,
    }),
  setOfflineQueueCount: (offlineQueueCount) => set({ offlineQueueCount }),
}));
