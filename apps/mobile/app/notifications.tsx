import React from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Card, PrimaryButton, ScreenContainer, StatusPill } from "../src/components/ui/Primitives";
import { API_BASE_URL, getStoredAccessToken } from "../src/services/api";
import { theme } from "../src/theme/tokens";

export default function NotificationsScreen() {
  const query = useQuery({
    queryKey: ["mobile-notifications"],
    queryFn: async () => {
      const tok = await getStoredAccessToken();
      const res = await fetch(`${API_BASE_URL}/api/v1/notifications/history`, {
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
      });
      if (!res.ok) throw new Error("Failed to load notifications");
      return (await res.json()) as Array<{
        id: string;
        incident_id: string;
        channel: string;
        destination: string;
        status: string;
        is_simulated: boolean;
        created_at: string;
      }>;
    },
  });

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <PrimaryButton title="Refresh Notifications" variant="secondary" onPress={() => query.refetch()} />
        {(query.data ?? []).length === 0 ? (
          <Card>
            <Text style={styles.meta}>No notification logs for this account yet.</Text>
          </Card>
        ) : (
          (query.data ?? []).map((n) => (
            <Card key={n.id} style={styles.card}>
              <StatusPill label={n.status} tone={n.status === "suppressed_demo" ? "amber" : "blue"} />
              <Text style={styles.title}>{n.channel.toUpperCase()} → {n.destination}</Text>
              <Text style={styles.meta}>{new Date(n.created_at).toLocaleString()}</Text>
            </Card>
          ))
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 12, paddingBottom: 32 },
  card: { gap: 6 },
  title: { fontSize: 14, fontWeight: "600", color: theme.colors.textPrimary },
  meta: { fontSize: 13, color: theme.colors.textSecondary },
});
