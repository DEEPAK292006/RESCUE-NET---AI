import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Card, FormInput, PrimaryButton, ScreenContainer } from "../src/components/ui/Primitives";
import { mobileApi } from "../src/services/api";
import { useAuthStore } from "../src/store/authStore";
import { theme } from "../src/theme/tokens";

export default function EmergencyContactsScreen() {
  const { contacts, refreshContacts } = useAuthStore();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [relationship, setRelationship] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleAdd = async () => {
    setError(null);
    setBusy(true);
    try {
      await mobileApi.addEmergencyContact({ name, phone, relationship, priority_order: contacts.length + 1 });
      setName("");
      setPhone("");
      setRelationship("");
      await refreshContacts();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add contact");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    await mobileApi.deleteEmergencyContact(id);
    await refreshContacts();
  };

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Card style={styles.card}>
          <Text style={styles.title}>Configured Contacts</Text>
          {contacts.length === 0 ? (
            <Text style={styles.meta}>No emergency contacts added yet.</Text>
          ) : (
            contacts.map((c) => (
              <View key={c.id} style={styles.contactRow}>
                <View style={styles.contactInfo}>
                  <Text style={styles.contactName}>{c.name}</Text>
                  <Text style={styles.meta}>{c.relationship} · {c.phone}</Text>
                </View>
                <PrimaryButton title="Remove" variant="secondary" onPress={() => handleDelete(c.id)} />
              </View>
            ))
          )}
        </Card>

        <Card style={styles.card}>
          <Text style={styles.title}>Add Emergency Contact</Text>
          {error ? <Text style={styles.err}>{error}</Text> : null}
          <FormInput label="Name" value={name} onChangeText={setName} />
          <FormInput label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <FormInput label="Relationship" value={relationship} onChangeText={setRelationship} />
          <PrimaryButton title="Add Contact" onPress={handleAdd} loading={busy} disabled={!name || !phone || !relationship} />
        </Card>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 14, paddingBottom: 32 },
  card: { gap: 10 },
  title: { fontSize: 16, fontWeight: "600", color: theme.colors.textPrimary },
  meta: { fontSize: 13, color: theme.colors.textSecondary },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
  },
  contactInfo: { flex: 1 },
  contactName: { fontSize: 14, fontWeight: "600", color: theme.colors.textPrimary },
  err: { fontSize: 13, color: theme.colors.emergencyRed },
});
