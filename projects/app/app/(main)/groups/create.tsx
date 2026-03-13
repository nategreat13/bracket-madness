import React, { useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { apiPost } from "../../../src/services/api";
import { logger } from "../../../src/services/logger";
import { useGroup } from "../../../src/contexts/GroupContext";
import { Button } from "../../../src/components/Button";
import { Input } from "../../../src/components/Input";
import { colors, fontSize, spacing } from "../../../src/theme";
import type { CreateGroupResponse } from "@madness/shared";

export default function CreateGroup() {
  const router = useRouter();
  const { refreshGroups } = useGroup();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleCreate = async () => {
    if (!name.trim()) {
      setError("Group name is required");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const { group } = await apiPost<CreateGroupResponse>("/groups", {
        name: name.trim(),
        tournamentId: "tournament_2024",
      });
      await refreshGroups();
      router.replace(`/(main)/groups/${group.id}/settings`);
    } catch (e: any) {
      logger.error("CreateGroup", "Failed to create group", e);
      setError(e.message || "Failed to create group");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Create Group</Text>

      <Input
        label="Group Name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Office Pool 2026"
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button title="Create" onPress={handleCreate} loading={loading} />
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
