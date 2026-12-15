import React, { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { Card, FormInput, PrimaryButton, ScreenContainer } from "../../src/components/ui/Primitives";
import { theme } from "../../src/theme/tokens";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);

  return (
    <ScreenContainer>
      <Card style={styles.card}>
        <Text style={styles.title}>Password Reset</Text>
        <Text style={styles.desc}>
          Enter your registered email address. Supabase Auth password reset emails are dispatched when connected to a live Supabase project.
        </Text>
        <FormInput
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="you@example.com"
        />
        {submitted ? (
          <Text style={styles.notice}>
            If an account exists for {email || "that address"}, a reset instruction has been queued (disabled in local Demo Mode).
          </Text>
        ) : null}
        <PrimaryButton title="Send Reset Link" onPress={() => setSubmitted(true)} disabled={!email.includes("@")} />
        <PrimaryButton title="Back to Sign In" variant="secondary" onPress={() => router.back()} />
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, marginTop: 12 },
  title: { fontSize: 20, fontWeight: "600", color: theme.colors.textPrimary },
  desc: { fontSize: 14, color: theme.colors.textSecondary, lineHeight: 20 },
  notice: { fontSize: 13, color: theme.colors.successGreen, marginBottom: 4 },
});
