import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { MailCheck } from "lucide-react-native";
import { Card, PrimaryButton, ScreenContainer } from "../../src/components/ui/Primitives";
import { useAuthStore } from "../../src/store/authStore";
import { theme } from "../../src/theme/tokens";

export default function VerifyEmailScreen() {
  const router = useRouter();
  const { user, setEmailVerified } = useAuthStore();

  const handleConfirm = () => {
    setEmailVerified(true);
    router.replace("/(auth)/profile-setup");
  };

  return (
    <ScreenContainer>
      <Card style={styles.card}>
        <MailCheck color={theme.colors.primaryBlue} size={28} />
        <Text style={styles.title}>Verify Your Email</Text>
        <Text style={styles.desc}>
          Account created for {user?.email ?? "your email"}. In production Supabase Auth, confirm the verification link sent to your inbox. In local Demo Mode you can proceed directly to profile setup.
        </Text>
        <View style={styles.actions}>
          <PrimaryButton title="Continue to Profile Setup" onPress={handleConfirm} />
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12, marginTop: 16 },
  title: { fontSize: 20, fontWeight: "600", color: theme.colors.textPrimary },
  desc: { fontSize: 14, color: theme.colors.textSecondary, lineHeight: 20 },
  actions: { marginTop: 8 },
});
