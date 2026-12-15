import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ShieldAlert } from "lucide-react-native";
import { useAuthStore } from "../src/store/authStore";
import { theme } from "../src/theme/tokens";

export default function SplashScreen() {
  const router = useRouter();
  const { user, loading, onboarded } = useAuthStore();

  useEffect(() => {
    if (loading) return;
    if (user) {
      router.replace("/(tabs)");
    } else if (!onboarded) {
      router.replace("/onboarding");
    } else {
      router.replace("/(auth)/login");
    }
  }, [loading, onboarded, router, user]);

  return (
    <View style={styles.container}>
      <View style={styles.logoBox}>
        <ShieldAlert color="#FFFFFF" size={32} />
      </View>
      <Text style={styles.title}>RescueNet AI</Text>
      <Text style={styles.subtitle}>Road Safety & Emergency Coordination</Text>
      <ActivityIndicator style={styles.spinner} color={theme.colors.primaryBlue} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  logoBox: {
    width: 64,
    height: 64,
    borderRadius: 14,
    backgroundColor: theme.colors.emergencyRed,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  title: { fontSize: 26, fontWeight: "700", color: theme.colors.textPrimary },
  subtitle: { marginTop: 6, fontSize: 14, color: theme.colors.textSecondary },
  spinner: { marginTop: 28 },
});
