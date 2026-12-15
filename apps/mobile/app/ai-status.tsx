import React from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Card, ScreenContainer, StatusPill } from "../src/components/ui/Primitives";
import { mobileApi } from "../src/services/api";
import { useMonitorStore } from "../src/store/monitorStore";
import { theme } from "../src/theme/tokens";

export default function AiStatusScreen() {
  const lastPrediction = useMonitorStore((s) => s.lastPrediction);
  const healthQuery = useQuery({
    queryKey: ["ai-health"],
    queryFn: () => mobileApi.aiHealth(),
  });

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Card style={styles.card}>
          <Text style={styles.title}>Model Health & Provenance</Text>
          {healthQuery.isLoading ? (
            <Text style={styles.meta}>Checking AI service...</Text>
          ) : healthQuery.data ? (
            <>
              <StatusPill
                label={healthQuery.data.artifact_loaded ? "Trained Artifact Active" : "Heuristic Fallback"}
                tone={healthQuery.data.artifact_loaded ? "green" : "amber"}
              />
              <Text style={styles.meta}>Model: {String(healthQuery.data.model_name)}</Text>
              <Text style={styles.meta}>Version: {String(healthQuery.data.model_version)}</Text>
              <Text style={styles.meta}>{String(healthQuery.data.dataset_provenance)}</Text>
              <Text style={styles.warn}>{String(healthQuery.data.limitations_notice)}</Text>
            </>
          ) : (
            <Text style={styles.warn}>AI service offline.</Text>
          )}
        </Card>

        {lastPrediction ? (
          <Card style={styles.card}>
            <Text style={styles.title}>Last Evaluated Window</Text>
            <Text style={styles.meta}>Prediction: {lastPrediction.predicted_class}</Text>
            <Text style={styles.meta}>Confidence Estimate: {(lastPrediction.confidence_score * 100).toFixed(1)}%</Text>
            <Text style={styles.meta}>Peak Linear Accel: {lastPrediction.peak_linear_accel_mss} m/s²</Text>
            <Text style={styles.meta}>Impact Gate (&gt;= 24 m/s²): {lastPrediction.impact_gate_passed ? "Passed" : "Not passed"}</Text>
            <Text style={styles.meta}>{lastPrediction.explanation_summary}</Text>
          </Card>
        ) : null}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 14, paddingBottom: 32 },
  card: { gap: 8 },
  title: { fontSize: 16, fontWeight: "600", color: theme.colors.textPrimary },
  meta: { fontSize: 13, color: theme.colors.textSecondary, lineHeight: 19 },
  warn: { fontSize: 12, color: theme.colors.warningAmber, lineHeight: 18 },
});
