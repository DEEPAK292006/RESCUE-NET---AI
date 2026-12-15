import React from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { Card, PrimaryButton, ScreenContainer, StatusPill } from "../src/components/ui/Primitives";
import { requestForegroundSensorAndLocationPermissions } from "../src/services/sensorMonitor";
import { useMonitorStore } from "../src/store/monitorStore";
import { theme } from "../src/theme/tokens";

export default function PrivacyPermissionsScreen() {
  const { sensorPermissionGranted, gpsPermissionGranted, setPermissions } = useMonitorStore();

  const requestAll = async () => {
    const res = await requestForegroundSensorAndLocationPermissions();
    setPermissions({ sensor: res.sensorGranted, gps: res.gpsGranted });
  };

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Card style={styles.card}>
          <Text style={styles.title}>Sensor & GPS Permissions</Text>
          <StatusPill label={`Motion Sensors: ${sensorPermissionGranted ? "Granted" : "Not granted"}`} tone={sensorPermissionGranted ? "green" : "amber"} />
          <StatusPill label={`Location (GPS): ${gpsPermissionGranted ? "Granted" : "Not granted"}`} tone={gpsPermissionGranted ? "green" : "amber"} />
          <PrimaryButton title="Request Foreground Permissions" onPress={requestAll} />
        </Card>

        <Card style={styles.card}>
          <Text style={styles.title}>Platform Background Limits (Transparency)</Text>
          <Text style={styles.meta}>
            • iOS suspends Expo JS motion sensors shortly after backgrounding. RescueNet AI stops reporting active monitoring whenever iOS suspends execution.
          </Text>
          <Text style={styles.meta}>
            • High-rate (&gt;=100 Hz) background capture on Android requires a custom development build with a dedicated foreground service rather than Expo Go.
          </Text>
          <Text style={styles.meta}>
            • Raw sensor windows are only uploaded when a crash candidate or SOS incident is escalated.
          </Text>
        </Card>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 14, paddingBottom: 32 },
  card: { gap: 10 },
  title: { fontSize: 16, fontWeight: "600", color: theme.colors.textPrimary },
  meta: { fontSize: 13, color: theme.colors.textSecondary, lineHeight: 19 },
});
