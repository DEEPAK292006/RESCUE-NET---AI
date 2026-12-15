import React, { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { Stack, useRouter } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import { useAuthStore } from "../src/store/authStore";
import { useMonitorStore } from "../src/store/monitorStore";
import { flushOfflineIncidentQueue, getQueuedIncidents } from "../src/services/offlineQueue";

const queryClient = new QueryClient();

export default function RootLayout() {
  const hydrate = useAuthStore((s) => s.hydrate);
  const countdownActive = useMonitorStore((s) => s.countdownActive);
  const setMonitoringActive = useMonitorStore((s) => s.setMonitoringActive);
  const setOfflineQueueCount = useMonitorStore((s) => s.setOfflineQueueCount);
  const router = useRouter();

  useEffect(() => {
    hydrate();
    getQueuedIncidents().then((q) => setOfflineQueueCount(q.length));

    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active" && Platform.OS === "ios") {
        // Honest OS lifecycle: iOS suspends Expo JS sensors in background; never report active protection.
        setMonitoringActive(false);
      }
      if (nextState === "active") {
        flushOfflineIncidentQueue().then(({ remaining }) => setOfflineQueueCount(remaining));
      }
    });
    return () => sub.remove();
  }, [hydrate, setMonitoringActive, setOfflineQueueCount]);

  useEffect(() => {
    if (countdownActive) {
      router.push("/emergency-confirmation");
    }
  }, [countdownActive, router]);

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: "#FFFFFF" },
          headerTintColor: "#1D1D1F",
          headerTitleStyle: { fontWeight: "600" },
          contentStyle: { backgroundColor: "#F5F5F7" },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="emergency-confirmation" options={{ title: "Emergency Confirmation", presentation: "fullScreenModal" }} />
        <Stack.Screen name="sos" options={{ title: "Request Emergency SOS" }} />
        <Stack.Screen name="ai-status" options={{ title: "AI Detection Status" }} />
        <Stack.Screen name="gps-location" options={{ title: "GPS Location" }} />
        <Stack.Screen name="emergency-contacts" options={{ title: "Emergency Contacts" }} />
        <Stack.Screen name="first-aid" options={{ title: "First-Aid Guidance" }} />
        <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="privacy-permissions" options={{ title: "Privacy & Permissions" }} />
        <Stack.Screen name="incidents/[id]" options={{ title: "Incident Details" }} />
      </Stack>
    </QueryClientProvider>
  );
}
