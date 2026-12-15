import React from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Card, ScreenContainer, StatusPill } from "../../src/components/ui/Primitives";
import { mobileApi } from "../../src/services/api";
import { useMonitorStore } from "../../src/store/monitorStore";
import { theme } from "../../src/theme/tokens";

export default function IncidentHistoryScreen() {
  const router = useRouter();
  const offlineQueueCount = useMonitorStore((s) => s.offlineQueueCount);
  const query = useQuery({
    queryKey: ["mobile-incident-history"],
    queryFn: () => mobileApi.listIncidents(),
  });

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={query.refetch} />}
      >
        {offlineQueueCount > 0 ? (
          <Card style={styles.queueBanner}>
            <Text style={styles.queueText}>
              {offlineQueueCount} offline SOS event(s) queued and awaiting connectivity replay.
            </Text>
          </Card>
        ) : null}

        {(query.data ?? []).length === 0 ? (
          <Card>
            <Text style={styles.emptyTitle}>No Incidents Recorded</Text>
            <Text style={styles.emptyDesc}>
              Confirmed SOS alerts and Demo Mode simulations appear here with live status updates.
            </Text>
          </Card>
        ) : (
          (query.data ?? []).map((inc) => (
            <Pressable key={inc.id} onPress={() => router.push(`/incidents/${inc.id}`)}>
              <Card style={styles.item}>
                <View style={styles.itemTop}>
                  <Text style={styles.itemTitle}>
                    {inc.location_label ?? `${inc.latitude.toFixed(4)}, ${inc.longitude.toFixed(4)}`}
                  </Text>
                  <StatusPill
                    label={inc.is_simulated ? "SIMULATED" : inc.status}
                    tone={inc.is_simulated ? "amber" : "blue"}
                  />
                </View>
                <Text style={styles.itemSub}>
                  Status: {inc.status} · Severity: {inc.severity}
                </Text>
                <Text style={styles.itemDate}>{new Date(inc.created_at).toLocaleString()}</Text>
              </Card>
            </Pressable>
          ))
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 12, paddingBottom: 32 },
  queueBanner: { backgroundColor: theme.colors.warningAmberBg, borderColor: "#FDE68A" },
  queueText: { fontSize: 13, fontWeight: "500", color: theme.colors.warningAmber },
  emptyTitle: { fontSize: 16, fontWeight: "600", color: theme.colors.textPrimary },
  emptyDesc: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 4 },
  item: { gap: 6 },
  itemTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  itemTitle: { flex: 1, fontSize: 15, fontWeight: "600", color: theme.colors.textPrimary },
  itemSub: { fontSize: 13, color: theme.colors.textSecondary },
  itemDate: { fontSize: 12, color: theme.colors.textSecondary },
});
