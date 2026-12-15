import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Cpu,
  HeartPulse,
  MapPin,
  Shield,
  Users,
  Wifi,
} from "lucide-react-native";
import { Card, PrimaryButton, ScreenContainer, StatusPill } from "../../src/components/ui/Primitives";
import { API_BASE_URL, mobileApi } from "../../src/services/api";
import { useAuthStore } from "../../src/store/authStore";
import { useMonitorStore } from "../../src/store/monitorStore";
import { theme } from "../../src/theme/tokens";

export default function HomeDashboardScreen() {
  const router = useRouter();
  const { user, contacts } = useAuthStore();
  const {
    monitoringActive,
    demoMode,
    sensorPermissionGranted,
    gpsPermissionGranted,
    achievedHz,
    offlineQueueCount,
  } = useMonitorStore();
  const [apiReachable, setApiReachable] = useState<boolean | null>(null);

  const incidentsQuery = useQuery({
    queryKey: ["mobile-incidents"],
    queryFn: () => mobileApi.listIncidents(),
    enabled: Boolean(user),
    retry: false,
  });

  const aiHealthQuery = useQuery({
    queryKey: ["mobile-ai-health"],
    queryFn: () => mobileApi.aiHealth(),
    enabled: Boolean(user),
    retry: false,
  });

  useEffect(() => {
    fetch(`${API_BASE_URL}/health`)
      .then((r) => setApiReachable(r.ok))
      .catch(() => setApiReachable(false));
  }, []);

  // Honest readiness check: NEVER claim "Protection Active" unless monitoring is genuinely running in current lifecycle.
  const protectionLabel = monitoringActive
    ? "Monitoring Active (Foreground)"
    : "Monitoring Inactive";
  const protectionTone = monitoringActive ? "green" : "amber";

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.greeting}>Hello, {user?.full_name ?? "Rider"}</Text>
            <Text style={styles.sub}>{demoMode ? "DEMO MODE (SIMULATED)" : "Standard Mode"}</Text>
          </View>
          <StatusPill label={protectionLabel} tone={protectionTone} />
        </View>

        <Pressable
          onPress={() => router.push("/sos")}
          accessibilityRole="button"
          accessibilityLabel="Trigger Emergency SOS"
          style={({ pressed }) => [styles.sosButton, { opacity: pressed ? 0.88 : 1 }]}
        >
          <AlertTriangle color="#FFFFFF" size={28} />
          <Text style={styles.sosTitle}>EMERGENCY SOS</Text>
          <Text style={styles.sosSub}>Tap to report an incident & share GPS coordinates</Text>
        </Pressable>

        <Card style={styles.readinessCard}>
          <Text style={styles.sectionTitle}>System Readiness</Text>
          <View style={styles.row}>
            <Activity color={theme.colors.primaryBlue} size={18} />
            <Text style={styles.rowLabel}>Motion Sensors</Text>
            <StatusPill
              label={
                monitoringActive
                  ? `Live (${achievedHz} Hz)`
                  : sensorPermissionGranted
                    ? "Permitted (Idle)"
                    : "Not Permitted"
              }
              tone={monitoringActive ? "green" : sensorPermissionGranted ? "blue" : "amber"}
            />
          </View>
          <View style={styles.row}>
            <MapPin color={theme.colors.primaryBlue} size={18} />
            <Text style={styles.rowLabel}>GPS Location</Text>
            <StatusPill
              label={gpsPermissionGranted ? "Granted" : "Needs Permission"}
              tone={gpsPermissionGranted ? "green" : "amber"}
            />
          </View>
          <View style={styles.row}>
            <Cpu color={theme.colors.primaryBlue} size={18} />
            <Text style={styles.rowLabel}>AI Model Engine</Text>
            <StatusPill
              label={aiHealthQuery.data ? String(aiHealthQuery.data.model_name ?? "Ready") : "Offline"}
              tone={aiHealthQuery.data ? "blue" : "neutral"}
            />
          </View>
          <View style={styles.row}>
            <Users color={theme.colors.primaryBlue} size={18} />
            <Text style={styles.rowLabel}>Emergency Contacts</Text>
            <StatusPill
              label={contacts.length > 0 ? `${contacts.length} Configured` : "None Set"}
              tone={contacts.length > 0 ? "green" : "amber"}
            />
          </View>
          <View style={styles.row}>
            <Wifi color={theme.colors.primaryBlue} size={18} />
            <Text style={styles.rowLabel}>API Connectivity</Text>
            <StatusPill
              label={
                apiReachable === null
                  ? "Checking..."
                  : apiReachable
                    ? "Connected"
                    : `Offline (${offlineQueueCount} queued)`
              }
              tone={apiReachable ? "green" : "red"}
            />
          </View>
        </Card>

        <View style={styles.quickGrid}>
          <PrimaryButton title="Open Sensor Monitor" onPress={() => router.push("/(tabs)/monitor")} />
          <PrimaryButton title="AI Status & Health" variant="secondary" onPress={() => router.push("/ai-status")} />
          <PrimaryButton title="First-Aid Guidance" variant="secondary" onPress={() => router.push("/first-aid")} />
          <PrimaryButton title="Privacy & Permissions" variant="secondary" onPress={() => router.push("/privacy-permissions")} />
        </View>

        <Card style={styles.recentCard}>
          <View style={styles.recentHeader}>
            <HeartPulse color={theme.colors.textPrimary} size={18} />
            <Text style={styles.sectionTitle}>Recent Incidents</Text>
          </View>
          {incidentsQuery.isLoading ? (
            <Text style={styles.muted}>Loading incident history...</Text>
          ) : (incidentsQuery.data ?? []).length === 0 ? (
            <Text style={styles.muted}>No incidents recorded yet.</Text>
          ) : (
            (incidentsQuery.data ?? []).slice(0, 3).map((inc) => (
              <Pressable
                key={inc.id}
                onPress={() => router.push(`/incidents/${inc.id}`)}
                style={styles.incidentRow}
              >
                <View>
                  <Text style={styles.incTitle}>
                    {inc.location_label ?? `${inc.latitude.toFixed(4)}, ${inc.longitude.toFixed(4)}`}
                  </Text>
                  <Text style={styles.incMeta}>
                    {inc.status} · {inc.is_simulated ? "SIMULATED" : inc.detection_source}
                  </Text>
                </View>
                <Shield color={theme.colors.textSecondary} size={16} />
              </Pressable>
            ))
          )}
        </Card>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 32, gap: 16 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 },
  greeting: { fontSize: 22, fontWeight: "700", color: theme.colors.textPrimary },
  sub: { fontSize: 12, fontWeight: "600", color: theme.colors.textSecondary, marginTop: 2 },
  sosButton: {
    backgroundColor: theme.colors.emergencyRed,
    borderRadius: 14,
    padding: 20,
    alignItems: "center",
    gap: 6,
  },
  sosTitle: { color: "#FFFFFF", fontSize: 20, fontWeight: "700" },
  sosSub: { color: "#FEE4E2", fontSize: 13 },
  readinessCard: { gap: 12 },
  sectionTitle: { fontSize: 15, fontWeight: "600", color: theme.colors.textPrimary },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowLabel: { flex: 1, fontSize: 14, color: theme.colors.textPrimary },
  quickGrid: { gap: 10 },
  recentCard: { gap: 10 },
  recentHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  muted: { fontSize: 13, color: theme.colors.textSecondary },
  incidentRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
  },
  incTitle: { fontSize: 14, fontWeight: "600", color: theme.colors.textPrimary },
  incMeta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
});
