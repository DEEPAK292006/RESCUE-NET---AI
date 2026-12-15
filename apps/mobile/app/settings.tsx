import React from "react";
import { ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { Card, PrimaryButton, ScreenContainer } from "../src/components/ui/Primitives";
import { useMonitorStore } from "../src/store/monitorStore";
import { theme } from "../src/theme/tokens";

export default function SettingsScreen() {
  const { demoMode, setDemoMode, countdownSeconds, setCountdownSeconds } = useMonitorStore();

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Card style={styles.card}>
          <View style={styles.row}>
            <View style={styles.flex1}>
              <Text style={styles.title}>Demo Mode (Safe Simulation)</Text>
              <Text style={styles.meta}>
                Labels all incidents as SIMULATED and suppresses external emergency SMS/calls.
              </Text>
            </View>
            <Switch value={demoMode} onValueChange={setDemoMode} />
          </View>
        </Card>

        <Card style={styles.card}>
          <Text style={styles.title}>Confirmation Countdown Duration</Text>
          <Text style={styles.meta}>Current: {countdownSeconds} seconds before auto-escalation.</Text>
          <View style={styles.btnRow}>
            {[10, 15, 20].map((sec) => (
              <PrimaryButton
                key={sec}
                title={`${sec}s`}
                variant={countdownSeconds === sec ? "primary" : "secondary"}
                onPress={() => setCountdownSeconds(sec)}
              />
            ))}
          </View>
        </Card>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 14 },
  card: { gap: 10 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  flex1: { flex: 1 },
  title: { fontSize: 15, fontWeight: "600", color: theme.colors.textPrimary },
  meta: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  btnRow: { flexDirection: "row", gap: 10 },
});
