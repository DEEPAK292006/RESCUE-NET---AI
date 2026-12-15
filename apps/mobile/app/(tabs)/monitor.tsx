import React, { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import * as Location from "expo-location";
import { Card, PrimaryButton, ScreenContainer, StatusPill } from "../../src/components/ui/Primitives";
import { mobileApi } from "../../src/services/api";
import {
  buildDemoMotorcycleCrashWindow,
  requestForegroundSensorAndLocationPermissions,
  startForegroundImuMonitor,
} from "../../src/services/sensorMonitor";
import { useMonitorStore } from "../../src/store/monitorStore";
import { theme } from "../../src/theme/tokens";

export default function SensorMonitorScreen() {
  const stopRef = useRef<(() => void) | null>(null);
  const locSubRef = useRef<Location.LocationSubscription | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [simRunning, setSimRunning] = useState(false);

  const {
    monitoringActive,
    achievedHz,
    sampleCount,
    peakLinearAccelMss,
    lastPrediction,
    latestGps,
    setPermissions,
    setMonitoringActive,
    updateTelemetry,
    setGps,
    setPrediction,
    triggerConfirmation,
  } = useMonitorStore();

  const handleStart = async () => {
    setStatusError(null);
    const perms = await requestForegroundSensorAndLocationPermissions();
    setPermissions({ sensor: perms.sensorGranted, gps: perms.gpsGranted });
    if (!perms.sensorGranted) {
      setStatusError("Motion sensor permission denied.");
      return;
    }

    if (perms.gpsGranted) {
      locSubRef.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: 1000, distanceInterval: 2 },
        (loc) => {
          setGps({
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
            accuracyM: loc.coords.accuracy ?? null,
            speedMps: loc.coords.speed ?? null,
            updatedAt: new Date().toISOString(),
          });
        },
      );
    }

    stopRef.current = await startForegroundImuMonitor({
      intervalMs: 50,
      onWindowReady: async (samples, peakLin, hz) => {
        updateTelemetry({
          achievedHz: hz,
          sampleCount: samples.length,
          peakLinearAccelMss: Number(peakLin.toFixed(2)),
          latestSamples: samples,
        });
        try {
          const pred = await mobileApi.detectCrash({
            samples,
            sampling_hz: hz,
            latitude: latestGps?.latitude ?? null,
            longitude: latestGps?.longitude ?? null,
            is_simulated: false,
          });
          setPrediction(pred);
          if (pred.requires_confirmation) {
            triggerConfirmation(samples, pred);
          }
        } catch {
          // Keep buffering locally when offline
        }
      },
    });
    setMonitoringActive(true);
  };

  const handleStop = () => {
    stopRef.current?.();
    stopRef.current = null;
    locSubRef.current?.remove();
    locSubRef.current = null;
    setMonitoringActive(false);
  };

  const handleRunDemoMotorcycleSimulation = async () => {
    setStatusError(null);
    setSimRunning(true);
    try {
      const demo = buildDemoMotorcycleCrashWindow();
      setGps({
        latitude: demo.gps.latitude,
        longitude: demo.gps.longitude,
        accuracyM: demo.gps.accuracyM,
        speedMps: demo.gps.speedMps,
        updatedAt: new Date().toISOString(),
      });
      updateTelemetry({
        achievedHz: 20.0,
        sampleCount: demo.samples.length,
        peakLinearAccelMss: 36.2,
        latestSamples: demo.samples,
      });
      const pred = await mobileApi.detectCrash({
        samples: demo.samples,
        sampling_hz: 20.0,
        latitude: demo.gps.latitude,
        longitude: demo.gps.longitude,
        is_simulated: true,
      });
      setPrediction(pred);
      triggerConfirmation(demo.samples, pred);
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : "Could not reach AI inference endpoint");
    } finally {
      setSimRunning(false);
    }
  };

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Card style={styles.card}>
          <View style={styles.topRow}>
            <Text style={styles.title}>Live IMU & GPS Capture</Text>
            <StatusPill
              label={monitoringActive ? "Active (Foreground)" : "Stopped"}
              tone={monitoringActive ? "green" : "neutral"}
            />
          </View>
          <Text style={styles.note}>
            Samples accelerometer & gyroscope at 20 Hz (50 ms) while active in the foreground. Background monitoring on iOS suspends automatically per OS limits.
          </Text>
          {statusError ? <Text style={styles.err}>{statusError}</Text> : null}
          <View style={styles.metrics}>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Achieved Rate</Text>
              <Text style={styles.metricValue}>{achievedHz} Hz</Text>
            </View>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Window Samples</Text>
              <Text style={styles.metricValue}>{sampleCount}/60</Text>
            </View>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Peak Linear Accel</Text>
              <Text style={styles.metricValue}>{peakLinearAccelMss} m/s²</Text>
            </View>
          </View>
          {monitoringActive ? (
            <PrimaryButton title="Stop Monitoring" variant="danger" onPress={handleStop} />
          ) : (
            <PrimaryButton title="Start Sensor Monitoring" onPress={handleStart} />
          )}
        </Card>

        <Card style={styles.card}>
          <Text style={styles.title}>Safe Demo Mode Simulation</Text>
          <Text style={styles.note}>
            Loads a pre-recorded synthetic rural motorcycle collision window (60 samples @ 20 Hz), runs real AI inference, and launches the 10-second confirmation countdown.
          </Text>
          <PrimaryButton
            title="Simulate Rural Motorcycle Impact (DEMO)"
            variant="secondary"
            loading={simRunning}
            onPress={handleRunDemoMotorcycleSimulation}
          />
        </Card>

        {lastPrediction ? (
          <Card style={styles.card}>
            <Text style={styles.title}>Latest AI Evaluation</Text>
            <Text style={styles.predText}>
              Class: {lastPrediction.predicted_class} ({Math.round(lastPrediction.confidence_score * 100)}%)
            </Text>
            <Text style={styles.note}>{lastPrediction.explanation_summary}</Text>
            <Text style={styles.disclaimer}>{lastPrediction.limitations_notice}</Text>
          </Card>
        ) : null}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 32, gap: 14 },
  card: { gap: 12 },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 16, fontWeight: "600", color: theme.colors.textPrimary },
  note: { fontSize: 13, color: theme.colors.textSecondary, lineHeight: 19 },
  err: { fontSize: 13, color: theme.colors.emergencyRed },
  metrics: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  metricBox: {
    flex: 1,
    backgroundColor: theme.colors.background,
    borderRadius: 8,
    padding: 10,
  },
  metricLabel: { fontSize: 11, color: theme.colors.textSecondary },
  metricValue: { fontSize: 16, fontWeight: "700", color: theme.colors.textPrimary, marginTop: 4 },
  predText: { fontSize: 14, fontWeight: "600", color: theme.colors.textPrimary },
  disclaimer: { fontSize: 12, color: theme.colors.warningAmber },
});
