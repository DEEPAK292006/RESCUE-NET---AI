import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { AlertOctagon } from "lucide-react-native";
import { Card, PrimaryButton, ScreenContainer, StatusPill } from "../src/components/ui/Primitives";
import { mobileApi } from "../src/services/api";
import { enqueueIncident } from "../src/services/offlineQueue";
import { useMonitorStore } from "../src/store/monitorStore";
import { theme } from "../src/theme/tokens";

export default function EmergencyConfirmationScreen() {
  const router = useRouter();
  const {
    countdownSeconds,
    lastPrediction,
    latestGps,
    pendingAlertSamples,
    pendingAlertTimestamp,
    demoMode,
    clearConfirmation,
    setOfflineQueueCount,
  } = useMonitorStore();

  const [remaining, setRemaining] = useState(countdownSeconds);
  const [escalating, setEscalating] = useState(false);
  const escalatedRef = useRef(false);

  const escalateIncident = useCallback(async () => {
    if (escalatedRef.current) return;
    escalatedRef.current = true;
    setEscalating(true);

    const idempotencyKey = `ai-${pendingAlertTimestamp ?? Date.now()}`;
    const payload = {
      detection_source: demoMode ? "demo_simulation" : "ai_sensor",
      severity: "critical",
      latitude: latestGps?.latitude ?? 37.4685,
      longitude: latestGps?.longitude ?? -122.192,
      location_accuracy_m: latestGps?.accuracyM ?? 10.0,
      location_label: demoMode ? "[SIMULATED] Skyline Blvd Rural Curve" : "Mobile GPS Coordinates",
      description: `Escalated after ${countdownSeconds}s confirmation countdown expired without cancellation.`,
      is_simulated: demoMode,
      samples: pendingAlertSamples.length >= 10 ? pendingAlertSamples : undefined,
      sampling_hz: 20.0,
    };

    try {
      const incident = await mobileApi.createIncident(payload, idempotencyKey);
      clearConfirmation();
      router.replace(`/incidents/${incident.id}`);
    } catch {
      await enqueueIncident(idempotencyKey, payload);
      setOfflineQueueCount(1);
      clearConfirmation();
      router.replace("/(tabs)/history");
    } finally {
      setEscalating(false);
    }
  }, [
    clearConfirmation,
    countdownSeconds,
    demoMode,
    latestGps,
    pendingAlertSamples,
    pendingAlertTimestamp,
    router,
    setOfflineQueueCount,
  ]);

  useEffect(() => {
    const timer = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          escalateIncident();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [escalateIncident]);

  const handleImSafe = () => {
    escalatedRef.current = true;
    clearConfirmation();
    router.back();
  };

  return (
    <ScreenContainer style={styles.container}>
      <Card style={styles.alertCard}>
        <View style={styles.badgeRow}>
          <AlertOctagon color={theme.colors.emergencyRed} size={28} />
          <StatusPill label={demoMode ? "DEMO / SIMULATED" : "LIVE ALERT"} tone="red" />
        </View>
        <Text style={styles.title}>Possible Accident Detected</Text>
        <Text style={styles.meta}>
          Time: {pendingAlertTimestamp ? new Date(pendingAlertTimestamp).toLocaleTimeString() : "Now"}
        </Text>
        <Text style={styles.meta}>
          Location:{" "}
          {latestGps
            ? `${latestGps.latitude.toFixed(5)}, ${latestGps.longitude.toFixed(5)}`
            : "37.46850, -122.19200 (Demo Fallback)"}
        </Text>
        {lastPrediction ? (
          <Text style={styles.meta}>
            AI Estimate: {Math.round(lastPrediction.confidence_score * 100)}% ({lastPrediction.predicted_class}) · Peak{" "}
            {lastPrediction.peak_linear_accel_mss} m/s²
          </Text>
        ) : null}
        <View style={styles.countdownBox}>
          <Text style={styles.countdownNum}>{remaining}s</Text>
          <Text style={styles.countdownLabel}>until emergency coordination alert is sent</Text>
        </View>
      </Card>

      <View style={styles.buttons}>
        <PrimaryButton
          title="I'm Safe — Cancel Alert"
          variant="secondary"
          onPress={handleImSafe}
          accessibilityLabel="I am safe, cancel emergency alert"
        />
        <PrimaryButton
          title="Request Emergency Help Now"
          variant="danger"
          loading={escalating}
          onPress={escalateIncident}
          accessibilityLabel="Request emergency help immediately"
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { justifyContent: "space-between", paddingBottom: 36 },
  alertCard: { gap: 10, borderColor: theme.colors.emergencyRed },
  badgeRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 22, fontWeight: "700", color: theme.colors.emergencyRed },
  meta: { fontSize: 13, color: theme.colors.textSecondary },
  countdownBox: {
    marginTop: 12,
    padding: 20,
    borderRadius: 10,
    backgroundColor: theme.colors.emergencyRedBg,
    alignItems: "center",
  },
  countdownNum: { fontSize: 48, fontWeight: "700", color: theme.colors.emergencyRed },
  countdownLabel: { fontSize: 13, color: theme.colors.textPrimary, marginTop: 4 },
  buttons: { gap: 12 },
});
