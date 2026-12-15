import React, { useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { Card, FormInput, PrimaryButton, ScreenContainer } from "../../src/components/ui/Primitives";
import { mobileApi } from "../../src/services/api";
import { useAuthStore } from "../../src/store/authStore";
import { theme } from "../../src/theme/tokens";

export default function EmergencyContactSetupScreen() {
  const router = useRouter();
  const refreshContacts = useAuthStore((s) => s.refreshContacts);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [relationship, setRelationship] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleAdd = async () => {
    setError(null);
    setBusy(true);
    try {
      await mobileApi.addEmergencyContact({ name, phone, relationship, priority_order: 1 });
      await refreshContacts();
      router.replace("/(tabs)");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save contact");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer>
      <ScrollView>
        <Text style={styles.desc}>Add a trusted emergency contact to be notified if an SOS is confirmed.</Text>
        <Card style={styles.card}>
          {error ? <Text style={styles.err}>{error}</Text> : null}
          <FormInput label="Contact Name" value={name} onChangeText={setName} placeholder="Maya Rider" />
          <FormInput label="Phone Number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+1-555-0199" />
          <FormInput label="Relationship" value={relationship} onChangeText={setRelationship} placeholder="Sibling / Spouse" />
          <PrimaryButton title="Save & Enter App" onPress={handleAdd} loading={busy} disabled={!name || !phone || !relationship} />
          <PrimaryButton title="Skip for Now" variant="secondary" onPress={() => router.replace("/(tabs)")} />
        </Card>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  desc: { fontSize: 14, color: theme.colors.textSecondary, marginBottom: 14 },
  card: { gap: 10 },
  err: { color: theme.colors.emergencyRed, fontSize: 13 },
});
