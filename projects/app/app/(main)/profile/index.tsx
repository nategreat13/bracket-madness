import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Alert, ScrollView, Share } from "react-native";
import { signOut } from "firebase/auth";
import { Ionicons } from "@expo/vector-icons";
import { firebaseAuth } from "../../../src/firebase";
import { apiPut, apiDelete } from "../../../src/services/api";
import { logger } from "../../../src/services/logger";
import { useAuth } from "../../../src/contexts/AuthContext";
import { useTestMode } from "../../../src/contexts/TestModeContext";
import { Button } from "../../../src/components/Button";
import { TextInputModal } from "../../../src/components/TextInputModal";
import { ToggleRow } from "../../../src/components/ToggleRow";
import { colors, fontSize, spacing, borderRadius } from "../../../src/theme";

export default function ProfileScreen() {
  const { profile, firebaseUser, refreshProfile } = useAuth();
  const { testMode, setTestMode } = useTestMode();
  const [editingName, setEditingName] = useState(false);
  const [devTaps, setDevTaps] = useState(0);
  const [logEntries, setLogEntries] = useState<import("../../../src/services/logger").LogEntry[]>([]);
  const [showLogs, setShowLogs] = useState(false);
  const showDevTools = __DEV__ || devTaps >= 7;

  const handleShowLogs = useCallback(async () => {
    const entries = await logger.getLogs();
    setLogEntries(entries);
    setShowLogs(true);
  }, []);

  const handleShareLogs = useCallback(async () => {
    const entries = await logger.getLogs();
    const text = entries.map(e => `[${e.timestamp}] ${e.level.toUpperCase()} [${e.context}] ${e.message}${e.details ? `\n  ${e.details}` : ""}`).join("\n");
    Share.share({ message: text || "No logs" });
  }, []);

  const handleSignOut = async () => {
    await signOut(firebaseAuth);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete Account",
      "This will permanently delete your account, brackets, and remove you from all groups. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            Alert.alert(
              "Are you sure?",
              "All your data will be permanently deleted.",
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Delete My Account",
                  style: "destructive",
                  onPress: async () => {
                    try {
                      await apiDelete("/auth/account");
                      await signOut(firebaseAuth);
                    } catch (e: any) {
                      logger.error("Profile", "Failed to delete account", e);
                      Alert.alert("Error", e.message || "Failed to delete account");
                    }
                  },
                },
              ]
            );
          },
        },
      ]
    );
  };

  const handleEditName = () => {
    setEditingName(true);
  };

  const handleSaveName = async (newName: string) => {
    setEditingName(false);
    try {
      await apiPut("/auth/profile", { displayName: newName });
      await refreshProfile();
    } catch (e: any) {
      logger.error("Profile", "Failed to update name", e);
      Alert.alert("Error", e.message || "Failed to update name");
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <TouchableOpacity style={styles.nameRow} onPress={handleEditName} activeOpacity={0.7}>
          <Text style={styles.name}>{profile?.displayName || "User"}</Text>
          <Ionicons name="pencil" size={16} color={colors.textSecondary} style={{ marginLeft: spacing.xs }} />
        </TouchableOpacity>
        <Text style={styles.email} onPress={() => setDevTaps((n) => n + 1)}>
          {firebaseUser?.email}
        </Text>
      </View>

      {showDevTools && (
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
          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md, alignSelf: "stretch" }}>
            <TouchableOpacity
              style={styles.devButton}
              onPress={handleShowLogs}
            >
              <Text style={styles.devButtonText}>View Logs</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.devButton}
              onPress={handleShareLogs}
            >
              <Text style={styles.devButtonText}>Share Logs</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.devButton}
              onPress={() => {
                logger.clearLogs();
                setLogEntries([]);
                Alert.alert("Cleared", "Logs cleared");
              }}
            >
              <Text style={[styles.devButtonText, { color: colors.error }]}>Clear</Text>
            </TouchableOpacity>
          </View>
          {showLogs && (
            <ScrollView style={styles.logContainer}>
              {logEntries.length === 0 ? (
                <Text style={styles.hint}>No logs</Text>
              ) : (
                logEntries.slice().reverse().map((entry, i) => (
                  <View key={i} style={styles.logEntry}>
                    <Text style={[
                      styles.logLevel,
                      entry.level === "error" && { color: colors.error },
                      entry.level === "warn" && { color: colors.warning },
                    ]}>
                      {entry.level.toUpperCase()}
                    </Text>
                    <Text style={styles.logText} numberOfLines={3}>
                      [{entry.context}] {entry.message}
                    </Text>
                    <Text style={styles.logTime}>
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </Text>
                  </View>
                ))
              )}
            </ScrollView>
          )}
        </View>
      )}

      <Button
        title="Log Out"
        onPress={handleSignOut}
        variant="outline"
        style={{ marginTop: spacing.xl }}
      />

      <Button
        title="Delete Account"
        onPress={handleDeleteAccount}
        variant="outline"
        style={{ marginTop: spacing.md }}
        textStyle={{ color: colors.error }}
      />

      <TextInputModal
        visible={editingName}
        title="Edit Display Name"
        placeholder="Display name"
        defaultValue={profile?.displayName || ""}
        onCancel={() => setEditingName(false)}
        onSubmit={handleSaveName}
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
  devButton: {
    flex: 1,
    backgroundColor: colors.surfaceLight,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.sm,
    alignItems: "center",
  },
  devButtonText: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
  logContainer: {
    marginTop: spacing.sm,
    maxHeight: 300,
    alignSelf: "stretch",
  },
  logEntry: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.xs,
  },
  logLevel: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: "700",
    width: 36,
  },
  logText: {
    color: colors.textSecondary,
    fontSize: 10,
    flex: 1,
  },
  logTime: {
    color: colors.textMuted,
    fontSize: 10,
  },
});
