import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Location from "expo-location";
import { Card, FormInput, PrimaryButton, ScreenContainer, StatusPill } from "../src/components/ui/Primitives";
import { mobileApi } from "../src/services/api";
import { enqueueIncident } from "../src/services/offlineQueue";
import { useMonitorStore } from "../src/store/monitorStore";
import { theme } from "../src/theme/tokens";

export default function SosScreen() {
  const router = useRouter();
  const { demoMode, latestGps, setGps, setOfflineQueueCount } = useMonitorStore();
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSendSos = async () => {
    setBusy(true);
    setStatusMsg(null);
    let coords = latestGps;
    try {
      if (!demoMode) {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status === "granted") {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
          coords = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyM: pos.coords.accuracy ?? null,
            speedMps: pos.coords.speed ?? null,
            updatedAt: new Date().toISOString(),
          };
          setGps(coords);
        }
      }
    } catch {
      // Fall back to latest cached or demo coordinates below
    }

    const idemKey = `sos-${Date.now()}`;
    const payload = {
      detection_source: demoMode ? "demo_simulation" : "manual_sos",
      severity: "critical",
      latitude: coords?.latitude ?? 37.4685,
      longitude: coords?.longitude ?? -122.192,
      location_accuracy_m: coords?.accuracyM ?? 15.0,
      location_label: demoMode ? "[SIMULATED] Manual Demo SOS Location" : "Manual Mobile SOS",
      description: notes.trim() || "Manual SOS triggered from RescueNet Mobile.",
      is_simulated: demoMode,
    };

    try {
      const incident = await mobileApi.createIncident(payload, idemKey);
      router.replace(`/incidents/${incident.id}`);
    } catch {
      await enqueueIncident(idemKey, payload);
      setOfflineQueueCount(1);
      setStatusMsg("Network unavailable. SOS queued locally with idempotency protection.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Card style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.title}>Manual SOS Request</Text>
            <StatusPill label={demoMode ? "SIMULATED" : "LIVE"} tone={demoMode ? "amber" : "red"} />
          </View>
          <Text style={styles.desc}>
            Creates a high-priority incident in RescueNet Coordination Center and queues alerts for your emergency contacts. In Demo Mode, no real emergency services or SMS gateways are contacted.
          </Text>
          <FormInput
            label="Situation Notes (Optional)"
            value={notes}
            onChangeText={setNotes}
            multiline
            placeholder="e.g. Motorcycle skid near milepost 14, rider conscious"
          />
          {statusMsg ? <Text style={styles.notice}>{statusMsg}</Text> : null}
          <PrimaryButton title="Send Emergency SOS" variant="danger" loading={busy} onPress={handleSendSos} />
        </Card>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 16 },
  card: { gap: 12 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 18, fontWeight: "700", color: theme.colors.textPrimary },
  desc: { fontSize: 13, color: theme.colors.textSecondary, lineHeight: 19 },
  notice: { fontSize: 13, color: theme.colors.warningAmber },
});
