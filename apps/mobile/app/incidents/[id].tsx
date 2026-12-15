import React from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Card, ScreenContainer, StatusPill } from "../../src/components/ui/Primitives";
import { mobileApi } from "../../src/services/api";
import { theme } from "../../src/theme/tokens";

export default function IncidentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({
    queryKey: ["mobile-incident-detail", id],
    queryFn: () => mobileApi.getIncidentDetail(String(id)),
    enabled: Boolean(id),
    refetchInterval: 5000,
  });

  const detail = query.data;

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={query.refetch} />}
      >
        {query.isLoading || !detail ? (
          <Card>
            <Text style={styles.meta}>{query.isError ? "Failed to load incident." : "Loading incident details..."}</Text>
          </Card>
        ) : (
          <>
            <Card style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.title}>{detail.incident.location_label ?? "Incident Report"}</Text>
                <StatusPill
                  label={detail.incident.is_simulated ? "SIMULATED" : detail.incident.status}
                  tone={detail.incident.is_simulated ? "amber" : "blue"}
                />
              </View>
              <Text style={styles.meta}>Status: {detail.incident.status}</Text>
              <Text style={styles.meta}>
                GPS: {detail.incident.latitude.toFixed(5)}, {detail.incident.longitude.toFixed(5)}
              </Text>
              <Text style={styles.meta}>Source: {detail.incident.detection_source}</Text>
            </Card>

            {detail.assignments.length > 0 ? (
              <Card style={styles.card}>
                <Text style={styles.title}>Assigned Ambulance</Text>
                <Text style={styles.meta}>
                  Unit: {detail.assignments[0].ambulance?.unit_code ?? detail.assignments[0].ambulance_id} ({detail.assignments[0].status})
                </Text>
                <Text style={styles.meta}>
                  Est. ETA: {detail.assignments[0].estimated_eta_minutes} min · {detail.assignments[0].estimated_distance_km} km ({detail.assignments[0].routing_source})
                </Text>
              </Card>
            ) : null}

            {detail.hospital_notifications.length > 0 ? (
              <Card style={styles.card}>
                <Text style={styles.title}>Hospital Notification</Text>
                <Text style={styles.meta}>
                  {detail.hospital_notifications[0].hospital_name ?? detail.hospital_notifications[0].hospital_id} — {detail.hospital_notifications[0].status}
                </Text>
                {detail.hospital_notifications[0].readiness_notes ? (
                  <Text style={styles.meta}>{detail.hospital_notifications[0].readiness_notes}</Text>
                ) : null}
              </Card>
            ) : null}

            <Card style={styles.card}>
              <Text style={styles.title}>Response Timeline</Text>
              {detail.timeline.map((t) => (
                <View key={t.id} style={styles.timelineItem}>
                  <Text style={styles.timelineTitle}>{t.title}</Text>
                  {t.detail ? <Text style={styles.meta}>{t.detail}</Text> : null}
                  <Text style={styles.timeText}>{new Date(t.created_at).toLocaleTimeString()}</Text>
                </View>
              ))}
            </Card>
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 12, paddingBottom: 32 },
  card: { gap: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: "600", color: theme.colors.textPrimary },
  meta: { fontSize: 13, color: theme.colors.textSecondary },
  timelineItem: { borderTopWidth: 1, borderTopColor: theme.colors.borderSubtle, paddingTop: 8, gap: 2 },
  timelineTitle: { fontSize: 14, fontWeight: "600", color: theme.colors.textPrimary },
  timeText: { fontSize: 11, color: theme.colors.textSecondary },
});
