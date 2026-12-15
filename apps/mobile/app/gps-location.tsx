import React, { useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import * as Location from "expo-location";
import { Card, PrimaryButton, ScreenContainer, StatusPill } from "../src/components/ui/Primitives";
import { useMonitorStore } from "../src/store/monitorStore";
import { theme } from "../src/theme/tokens";

export default function GpsLocationScreen() {
  const { latestGps, gpsPermissionGranted, setGps, setPermissions } = useMonitorStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRefresh = async () => {
    setBusy(true);
    setError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      const granted = perm.status === "granted";
      setPermissions({ gps: granted });
      if (!granted) {
        setError("Location permission not granted.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setGps({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyM: pos.coords.accuracy ?? null,
        speedMps: pos.coords.speed ?? null,
        updatedAt: new Date().toISOString(),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to obtain GPS fix");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Card style={styles.card}>
          <StatusPill label={gpsPermissionGranted ? "GPS Permitted" : "Permission Required"} tone={gpsPermissionGranted ? "green" : "amber"} />
          <Text style={styles.title}>Current Coordinates</Text>
          {latestGps ? (
            <>
              <Text style={styles.meta}>Latitude: {latestGps.latitude.toFixed(6)}</Text>
              <Text style={styles.meta}>Longitude: {latestGps.longitude.toFixed(6)}</Text>
              <Text style={styles.meta}>Accuracy: {latestGps.accuracyM != null ? `${latestGps.accuracyM.toFixed(1)} m` : "Unknown"}</Text>
              <Text style={styles.meta}>Speed: {latestGps.speedMps != null ? `${latestGps.speedMps.toFixed(2)} m/s` : "Unavailable"}</Text>
              <Text style={styles.meta}>Updated: {new Date(latestGps.updatedAt).toLocaleTimeString()}</Text>
            </>
          ) : (
            <Text style={styles.meta}>No GPS fix captured yet.</Text>
          )}
          {error ? <Text style={styles.err}>{error}</Text> : null}
          <PrimaryButton title="Acquire GPS Fix" onPress={handleRefresh} loading={busy} />
        </Card>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 14 },
  card: { gap: 10 },
  title: { fontSize: 16, fontWeight: "600", color: theme.colors.textPrimary },
  meta: { fontSize: 14, color: theme.colors.textSecondary },
  err: { fontSize: 13, color: theme.colors.emergencyRed },
});
