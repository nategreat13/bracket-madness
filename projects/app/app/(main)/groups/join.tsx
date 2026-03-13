import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { apiPost } from "../../../src/services/api";
import { logger } from "../../../src/services/logger";
import { useGroup } from "../../../src/contexts/GroupContext";
import { Button } from "../../../src/components/Button";
import { Input } from "../../../src/components/Input";
import { colors, fontSize, spacing } from "../../../src/theme";
import type { JoinGroupResponse } from "@madness/shared";

export default function JoinGroup() {
  const router = useRouter();
  const { refreshGroups } = useGroup();
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleJoin = async () => {
    if (!inviteCode.trim()) {
      setError("Invite code is required");
      return;
    }

    setLoading(true);
    setError("");

    try {
      await apiPost<JoinGroupResponse>("/groups/join", {
        inviteCode: inviteCode.trim().toUpperCase(),
      });
      await refreshGroups();
      router.back();
    } catch (e: any) {
      logger.error("JoinGroup", "Failed to join group", e);
      setError(e.message || "Invalid invite code");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Join Group</Text>

      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Input
            label="Invite Code"
            value={inviteCode}
            onChangeText={setInviteCode}
            placeholder="Enter invite code"
            autoCapitalize="characters"
          />
        </View>
        <TouchableOpacity
          style={styles.pasteButton}
          onPress={async () => {
            const text = await Clipboard.getStringAsync();
            if (text) setInviteCode(text.trim().toUpperCase());
          }}
        >
          <Ionicons name="clipboard-outline" size={20} color={colors.accent} />
        </TouchableOpacity>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button title="Join" onPress={handleJoin} loading={loading} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing.lg,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: "700",
    marginBottom: spacing.lg,
  },
  error: {
    color: colors.error,
    fontSize: fontSize.sm,
    marginBottom: spacing.sm,
  },
  pasteButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
});
