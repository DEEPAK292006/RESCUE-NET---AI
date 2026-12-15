import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Activity, MapPin, ShieldCheck } from "lucide-react-native";
import { Card, PrimaryButton, ScreenContainer } from "../src/components/ui/Primitives";
import { useAuthStore } from "../src/store/authStore";
import { theme } from "../src/theme/tokens";

export default function OnboardingScreen() {
  const router = useRouter();
  const setOnboarded = useAuthStore((s) => s.setOnboarded);

  const handleContinue = () => {
    setOnboarded(true);
    router.replace("/(auth)/login");
  };

  return (
    <ScreenContainer style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.kicker}>RESCUENET AI · HACKATHON 2027</Text>
        <Text style={styles.title}>Every second matters. Every response counts.</Text>
        <Text style={styles.lead}>
          RescueNet AI assists with motion-based impact detection, user-confirmed SOS alerts, and emergency coordination.
        </Text>
      </View>

      <View style={styles.list}>
        <Card style={styles.item}>
          <Activity color={theme.colors.primaryBlue} size={22} />
          <View style={styles.itemBody}>
            <Text style={styles.itemTitle}>Experimental Impact Monitoring</Text>
            <Text style={styles.itemDesc}>
              Uses device sensors while active. Confidence scores are estimates, never guaranteed collision detection.
            </Text>
          </View>
        </Card>
        <Card style={styles.item}>
          <ShieldCheck color={theme.colors.successGreen} size={22} />
          <View style={styles.itemBody}>
            <Text style={styles.itemTitle}>10-Second Confirmation Gate</Text>
            <Text style={styles.itemDesc}>
              Always asks you to confirm before escalating an alert, with one-tap "I&apos;m Safe" cancellation.
            </Text>
          </View>
        </Card>
        <Card style={styles.item}>
          <MapPin color={theme.colors.emergencyRed} size={22} />
          <View style={styles.itemBody}>
            <Text style={styles.itemTitle}>Demo & Coordination Transparency</Text>
            <Text style={styles.itemDesc}>
              Hackathon prototype: does not contact official 911/112 dispatch or replace certified vehicle safety systems.
            </Text>
          </View>
        </Card>
      </View>

      <PrimaryButton title="Continue to Sign In" onPress={handleContinue} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { justifyContent: "space-between", paddingBottom: 36, paddingTop: 56 },
  header: { gap: 10 },
  kicker: { fontSize: 11, fontWeight: "700", letterSpacing: 1, color: theme.colors.primaryBlue },
  title: { fontSize: 28, fontWeight: "700", color: theme.colors.textPrimary, lineHeight: 34 },
  lead: { fontSize: 15, color: theme.colors.textSecondary, lineHeight: 22 },
  list: { gap: 12 },
  item: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  itemBody: { flex: 1 },
  itemTitle: { fontSize: 15, fontWeight: "600", color: theme.colors.textPrimary },
  itemDesc: { marginTop: 4, fontSize: 13, color: theme.colors.textSecondary, lineHeight: 19 },
});
