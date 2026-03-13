import React, { useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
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

      <Input
        label="Invite Code"
        value={inviteCode}
        onChangeText={setInviteCode}
        placeholder="Enter invite code"
        autoCapitalize="characters"
      />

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
});
