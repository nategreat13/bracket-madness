import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { signOut } from "firebase/auth";
import { firebaseAuth } from "../../../src/firebase";
import { useAuth } from "../../../src/contexts/AuthContext";
import { useTestMode } from "../../../src/contexts/TestModeContext";
import { Button } from "../../../src/components/Button";
import { ToggleRow } from "../../../src/components/ToggleRow";
import { colors, fontSize, spacing, borderRadius } from "../../../src/theme";

export default function ProfileScreen() {
  const { profile, firebaseUser } = useAuth();
  const { testMode, setTestMode } = useTestMode();

  const handleSignOut = async () => {
    await signOut(firebaseAuth);
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.name}>{profile?.displayName || "User"}</Text>
        <Text style={styles.email}>{firebaseUser?.email}</Text>
      </View>

      {__DEV__ && (
        <View style={[styles.card, { marginTop: spacing.lg }]}>
          <Text style={styles.sectionTitle}>Dev Tools</Text>
          <ToggleRow
            label="Test Mode"
            value={testMode}
            onValueChange={setTestMode}
          />
          {testMode && (
            <Text style={styles.hint}>
              Reading tournament data from test/ path
            </Text>
          )}
        </View>
      )}

      <Button
        title="Sign Out"
        onPress={handleSignOut}
        variant="outline"
        style={{ marginTop: spacing.xl }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing.lg,
    paddingTop: spacing.xxl,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  name: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: "700",
    marginBottom: spacing.xs,
  },
  email: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
  },
  sectionTitle: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: spacing.sm,
    alignSelf: "flex-start",
  },
  hint: {
    color: colors.warning,
    fontSize: fontSize.xs,
    marginTop: spacing.xs,
    alignSelf: "flex-start",
  },
});
