import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, Alert, Platform } from "react-native";
import { signOut } from "firebase/auth";
import { Ionicons } from "@expo/vector-icons";
import { firebaseAuth } from "../../../src/firebase";
import { apiPut } from "../../../src/services/api";
import { useAuth } from "../../../src/contexts/AuthContext";
import { useTestMode } from "../../../src/contexts/TestModeContext";
import { Button } from "../../../src/components/Button";
import { ToggleRow } from "../../../src/components/ToggleRow";
import { colors, fontSize, spacing, borderRadius } from "../../../src/theme";

export default function ProfileScreen() {
  const { profile, firebaseUser, refreshProfile } = useAuth();
  const { testMode, setTestMode } = useTestMode();

  const handleSignOut = async () => {
    await signOut(firebaseAuth);
  };

  const handleEditName = () => {
    if (Platform.OS === "ios") {
      Alert.prompt(
        "Edit Display Name",
        "Enter a new display name:",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Save",
            onPress: async (newName?: string) => {
              if (newName && newName.trim()) {
                try {
                  await apiPut("/auth/profile", { displayName: newName.trim() });
                  await refreshProfile();
                } catch (e: any) {
                  Alert.alert("Error", e.message || "Failed to update name");
                }
              }
            },
          },
        ],
        "plain-text",
        profile?.displayName || ""
      );
    } else {
      Alert.alert(
        "Edit Display Name",
        `Current name: "${profile?.displayName || "User"}"`,
        [{ text: "OK" }]
      );
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <TouchableOpacity style={styles.nameRow} onPress={handleEditName} activeOpacity={0.7}>
          <Text style={styles.name}>{profile?.displayName || "User"}</Text>
          <Ionicons name="pencil" size={16} color={colors.textSecondary} style={{ marginLeft: spacing.xs }} />
        </TouchableOpacity>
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
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: spacing.xs,
  },
  name: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: "700",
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
