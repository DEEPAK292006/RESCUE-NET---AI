import React, { useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { Card, FormInput, PrimaryButton, ScreenContainer } from "../../src/components/ui/Primitives";
import { mobileApi } from "../../src/services/api";
import { useAuthStore } from "../../src/store/authStore";
import { theme } from "../../src/theme/tokens";

export default function ProfileSetupScreen() {
  const router = useRouter();
  const { user, setUser } = useAuthStore();
  const [bloodType, setBloodType] = useState(user?.blood_type ?? "");
  const [medicalNotes, setMedicalNotes] = useState(user?.medical_notes ?? "");
  const [busy, setBusy] = useState(false);

  const handleSave = async () => {
    setBusy(true);
    try {
      const updated = await mobileApi.updateProfile({
        blood_type: bloodType.trim() || null,
        medical_notes: medicalNotes.trim() || null,
      });
      setUser(updated);
      router.replace("/(auth)/emergency-contacts-setup");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer>
      <ScrollView>
        <Text style={styles.desc}>Optional medical details shared with coordinators during an active SOS.</Text>
        <Card style={styles.card}>
          <FormInput label="Blood Type (Optional)" value={bloodType} onChangeText={setBloodType} placeholder="e.g. O+" />
          <FormInput
            label="Allergies / Medical Notes (Optional)"
            value={medicalNotes}
            onChangeText={setMedicalNotes}
            multiline
            placeholder="None declared"
          />
          <PrimaryButton title="Save & Continue" onPress={handleSave} loading={busy} />
          <PrimaryButton title="Skip for Now" variant="secondary" onPress={() => router.replace("/(auth)/emergency-contacts-setup")} />
        </Card>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  desc: { fontSize: 14, color: theme.colors.textSecondary, marginBottom: 14 },
  card: { gap: 10 },
});
