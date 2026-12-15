import React, { useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { Card, FormInput, PrimaryButton, ScreenContainer } from "../../src/components/ui/Primitives";
import { useAuthStore } from "../../src/store/authStore";
import { theme } from "../../src/theme/tokens";

interface RegisterForm {
  full_name: string;
  email: string;
  phone: string;
  password: string;
}

export default function RegisterScreen() {
  const router = useRouter();
  const registerUser = useAuthStore((s) => s.register);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { control, handleSubmit } = useForm<RegisterForm>({
    defaultValues: { full_name: "", email: "", phone: "", password: "" },
  });

  const onSubmit = async (values: RegisterForm) => {
    setError(null);
    setBusy(true);
    try {
      await registerUser({
        full_name: values.full_name.trim(),
        email: values.email.trim(),
        phone: values.phone.trim() || undefined,
        password: values.password,
      });
      router.replace("/(auth)/verify-email");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Registration failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.subtitle}>Register as a Citizen user for crash monitoring & SOS.</Text>
        <Card>
          {error ? <Text style={styles.err}>{error}</Text> : null}
          <Controller
            control={control}
            name="full_name"
            rules={{ required: "Full name is required" }}
            render={({ field: { onChange, value }, fieldState }) => (
              <FormInput label="Full Name" value={value} onChangeText={onChange} error={fieldState.error?.message} />
            )}
          />
          <Controller
            control={control}
            name="email"
            rules={{ required: "Email is required" }}
            render={({ field: { onChange, value }, fieldState }) => (
              <FormInput
                label="Email"
                value={value}
                onChangeText={onChange}
                autoCapitalize="none"
                keyboardType="email-address"
                error={fieldState.error?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="phone"
            render={({ field: { onChange, value } }) => (
              <FormInput label="Phone (optional)" value={value} onChangeText={onChange} keyboardType="phone-pad" />
            )}
          />
          <Controller
            control={control}
            name="password"
            rules={{ required: "Min 8 characters" }}
            render={({ field: { onChange, value }, fieldState }) => (
              <FormInput
                label="Password"
                value={value}
                onChangeText={onChange}
                secureTextEntry
                error={fieldState.error?.message}
              />
            )}
          />
          <PrimaryButton title="Create Account" onPress={handleSubmit(onSubmit)} loading={busy} />
        </Card>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 32 },
  subtitle: { fontSize: 14, color: theme.colors.textSecondary, marginBottom: 16 },
  err: { color: theme.colors.emergencyRed, marginBottom: 10, fontSize: 13 },
});
