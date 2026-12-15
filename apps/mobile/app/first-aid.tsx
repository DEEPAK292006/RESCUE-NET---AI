import React from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { Card, ScreenContainer, StatusPill } from "../src/components/ui/Primitives";
import { theme } from "../src/theme/tokens";

const FIRST_AID_GUIDANCE = [
  {
    title: "1. Ensure Scene Safety First",
    source: "IFRC International First Aid Guidelines",
    body: "Before approaching a crash scene, check for oncoming traffic, fuel leaks, fire, or downed power lines. Turn on hazard lights and keep bystanders clear.",
  },
  {
    title: "2. Call Local Emergency Services Immediately",
    source: "WHO Basic Emergency Care (BEC)",
    body: "Contact your local official emergency number (e.g., 112 / 911 / 999) and follow dispatcher instructions. RescueNet AI does not replace official dispatch.",
  },
  {
    title: "3. Do Not Move Victims Unless in Immediate Danger",
    source: "IFRC / WHO Trauma Principles",
    body: "Unless there is fire or imminent secondary collision risk, avoid moving crash victims—especially motorcycle riders—to prevent worsening spinal injuries. Do not remove a tight helmet unless airway management by trained responders requires it.",
  },
  {
    title: "4. Control Severe External Bleeding",
    source: "WHO Basic Emergency Care (BEC)",
    body: "Apply firm, direct manual pressure over the bleeding site using clean cloth or sterile dressing while waiting for trained paramedics.",
  },
];

export default function FirstAidScreen() {
  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Card style={styles.noticeCard}>
          <StatusPill label="Reviewed Reference Guidance" tone="blue" />
          <Text style={styles.noticeText}>
            Informational only — not a medical diagnosis or personalized clinical instruction. Always follow instructions from official emergency services and trained medical personnel.
          </Text>
        </Card>
        {FIRST_AID_GUIDANCE.map((item) => (
          <Card key={item.title} style={styles.card}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.source}>Source: {item.source}</Text>
            <Text style={styles.body}>{item.body}</Text>
          </Card>
        ))}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 12, paddingBottom: 32 },
  noticeCard: { gap: 8, backgroundColor: "#EAF3FC", borderColor: "#B6D7F9" },
  noticeText: { fontSize: 13, color: theme.colors.textPrimary, lineHeight: 19 },
  card: { gap: 6 },
  title: { fontSize: 15, fontWeight: "600", color: theme.colors.textPrimary },
  source: { fontSize: 12, fontWeight: "500", color: theme.colors.primaryBlue },
  body: { fontSize: 13, color: theme.colors.textSecondary, lineHeight: 19 },
});
