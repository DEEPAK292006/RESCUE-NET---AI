import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Card, PrimaryButton, ScreenContainer, StatusPill } from "../../src/components/ui/Primitives";
import { useAuthStore } from "../../src/store/authStore";
import { theme } from "../../src/theme/tokens";

export default function ProfileScreen() {
  const router = useRouter();
  const { user, contacts, logout } = useAuthStore();

  const handleLogout = async () => {
    await logout();
    router.replace("/(auth)/login");
  };

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Card style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.name}>{user?.full_name ?? "Guest"}</Text>
            <StatusPill label={user?.role ?? "citizen"} tone="blue" />
          </View>
          <Text style={styles.meta}>{user?.email}</Text>
          <Text style={styles.meta}>Blood type: {user?.blood_type ?? "Not set"}</Text>
          <Text style={styles.meta}>Medical notes: {user?.medical_notes ?? "None declared"}</Text>
        </Card>

        <View style={styles.actions}>
          <PrimaryButton title={`Emergency Contacts (${contacts.length})`} variant="secondary" onPress={() => router.push("/emergency-contacts")} />
          <PrimaryButton title="GPS Location Diagnostics" variant="secondary" onPress={() => router.push("/gps-location")} />
          <PrimaryButton title="AI Detection Status" variant="secondary" onPress={() => router.push("/ai-status")} />
          <PrimaryButton title="First-Aid Information" variant="secondary" onPress={() => router.push("/first-aid")} />
          <PrimaryButton title="Notifications" variant="secondary" onPress={() => router.push("/notifications")} />
          <PrimaryButton title="Settings" variant="secondary" onPress={() => router.push("/settings")} />
          <PrimaryButton title="Privacy & Permissions" variant="secondary" onPress={() => router.push("/privacy-permissions")} />
          <PrimaryButton title="Sign Out" variant="danger" onPress={handleLogout} />
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 16, paddingBottom: 32 },
  card: { gap: 6 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  name: { fontSize: 18, fontWeight: "700", color: theme.colors.textPrimary },
  meta: { fontSize: 13, color: theme.colors.textSecondary },
  actions: { gap: 10 },
});
