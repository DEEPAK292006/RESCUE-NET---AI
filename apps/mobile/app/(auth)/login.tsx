import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { Card, FormInput, PrimaryButton, ScreenContainer } from "../../src/components/ui/Primitives";
import { useAuthStore } from "../../src/store/authStore";
import { theme } from "../../src/theme/tokens";

interface LoginForm {
  email: string;
  password: string;
}

export default function LoginScreen() {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { control, handleSubmit, setValue } = useForm<LoginForm>({
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginForm) => {
    setError(null);
    setBusy(true);
    try {
      await login(values.email.trim(), values.password);
      router.replace("/(tabs)");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  const fillDemoCitizen = () => {
    setValue("email", "citizen@demo.rescuenet.example.com");
    setValue("password", "DemoPass123!");
  };

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>RescueNet AI</Text>
        <Text style={styles.subtitle}>Sign in to access safety monitoring and SOS coordination.</Text>

        <Card style={styles.card}>
          {error ? <Text style={styles.errorBanner}>{error}</Text> : null}
          <Controller
            control={control}
            name="email"
            rules={{ required: "Email is required" }}
            render={({ field: { onChange, value }, fieldState }) => (
              <FormInput
                label="Email Address"
                value={value}
                onChangeText={onChange}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="you@example.com"
                error={fieldState.error?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="password"
            rules={{ required: "Password is required" }}
            render={({ field: { onChange, value }, fieldState }) => (
              <FormInput
                label="Password"
                value={value}
                onChangeText={onChange}
                secureTextEntry
                placeholder="Enter password"
                error={fieldState.error?.message}
              />
            )}
          />
          <PrimaryButton title="Sign In" onPress={handleSubmit(onSubmit)} loading={busy} />
          <View style={styles.demoBox}>
            <PrimaryButton
              title="Use Demo Citizen Account (SIMULATED)"
              variant="secondary"
              onPress={fillDemoCitizen}
            />
          </View>
        </Card>

        <View style={styles.links}>
          <TouchableOpacity onPress={() => router.push("/(auth)/register")}>
            <Text style={styles.link}>Create new account</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push("/(auth)/forgot-password")}>
            <Text style={styles.link}>Forgot password?</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 32 },
  title: { fontSize: 26, fontWeight: "700", color: theme.colors.textPrimary, marginTop: 12 },
  subtitle: { fontSize: 14, color: theme.colors.textSecondary, marginTop: 6, marginBottom: 20 },
  card: { gap: 4 },
  errorBanner: {
    backgroundColor: theme.colors.emergencyRedBg,
    color: theme.colors.emergencyRed,
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
    fontSize: 13,
  },
  demoBox: { marginTop: 10 },
  links: { flexDirection: "row", justifyContent: "space-between", marginTop: 20 },
  link: { color: theme.colors.primaryBlue, fontSize: 14, fontWeight: "500" },
});
