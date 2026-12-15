import { Stack } from "expo-router";

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: "#FFFFFF" },
        headerTintColor: "#1D1D1F",
        contentStyle: { backgroundColor: "#F5F5F7" },
      }}
    >
      <Stack.Screen name="login" options={{ title: "Sign In" }} />
      <Stack.Screen name="register" options={{ title: "Create Account" }} />
      <Stack.Screen name="verify-email" options={{ title: "Verify Email" }} />
      <Stack.Screen name="forgot-password" options={{ title: "Reset Password" }} />
      <Stack.Screen name="profile-setup" options={{ title: "Profile Setup" }} />
      <Stack.Screen name="emergency-contacts-setup" options={{ title: "Emergency Contacts" }} />
    </Stack>
  );
}
