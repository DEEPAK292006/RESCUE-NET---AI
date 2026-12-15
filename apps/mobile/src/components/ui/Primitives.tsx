import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { theme } from "../../theme/tokens";

export function ScreenContainer({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function PrimaryButton({
  title,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger";
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
}) {
  const bg =
    variant === "danger"
      ? theme.colors.emergencyRed
      : variant === "secondary"
        ? theme.colors.surface
        : theme.colors.primaryBlue;
  const fg = variant === "secondary" ? theme.colors.textPrimary : "#FFFFFF";
  const borderColor = variant === "secondary" ? theme.colors.border : bg;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor, opacity: disabled ? 0.5 : pressed ? 0.86 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function FormInput({
  label,
  error,
  ...props
}: TextInputProps & { label: string; error?: string }) {
  return (
    <View style={styles.inputGroup}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={theme.colors.textSecondary}
        style={[styles.input, error ? styles.inputError : null]}
        {...props}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

export function StatusPill({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "blue" | "red" | "green" | "amber";
}) {
  const map = {
    neutral: { bg: theme.colors.neutralBadgeBg, fg: theme.colors.textPrimary },
    blue: { bg: "#EAF3FC", fg: theme.colors.primaryBlue },
    red: { bg: theme.colors.emergencyRedBg, fg: theme.colors.emergencyRed },
    green: { bg: theme.colors.successGreenBg, fg: theme.colors.successGreen },
    amber: { bg: theme.colors.warningAmberBg, fg: theme.colors.warningAmber },
  };
  return (
    <View style={[styles.pill, { backgroundColor: map[tone].bg }]}>
      <Text style={[styles.pillText, { color: map[tone].fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.lg,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
  },
  button: {
    minHeight: 48,
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.spacing.lg,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: "600",
  },
  inputGroup: {
    marginBottom: theme.spacing.md,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "500",
    color: theme.colors.textPrimary,
    marginBottom: 6,
  },
  input: {
    minHeight: 44,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingHorizontal: 12,
    fontSize: 15,
    color: theme.colors.textPrimary,
  },
  inputError: {
    borderColor: theme.colors.emergencyRed,
  },
  errorText: {
    marginTop: 4,
    fontSize: 12,
    color: theme.colors.emergencyRed,
  },
  pill: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.radii.sm,
  },
  pillText: {
    fontSize: 12,
    fontWeight: "600",
  },
});
