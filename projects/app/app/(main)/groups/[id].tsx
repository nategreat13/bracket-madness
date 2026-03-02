import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { apiGet } from "../../../src/services/api";
import { colors, fontSize, spacing, borderRadius } from "../../../src/theme";
import type { Group, GetGroupResponse } from "@madness/shared";

export default function GroupDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [group, setGroup] = useState<Group | null>(null);

  useEffect(() => {
    if (id) {
      apiGet<GetGroupResponse>(`/groups/${id}`).then(({ group: g }) => setGroup(g));
    }
  }, [id]);

  if (!group) {
    return (
      <View style={styles.container}>
        <Text style={styles.loading}>Loading...</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{group.name}</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Invite Code</Text>
        <Text style={styles.code}>{group.inviteCode}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Sure Picks</Text>
        <Text style={styles.value}>
          {group.surePickConfig.enabled ? "Enabled" : "Disabled"}
        </Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Repicks</Text>
        <Text style={styles.value}>
          {group.repickConfig.enabled
            ? `${group.repickConfig.repickCount} allowed`
            : "Disabled"}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    padding: spacing.lg,
  },
  loading: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    textAlign: "center",
    marginTop: spacing.xxl,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xxl,
    fontWeight: "700",
    marginBottom: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    marginBottom: spacing.xs,
  },
  code: {
    color: colors.accent,
    fontSize: fontSize.xl,
    fontWeight: "700",
    letterSpacing: 2,
  },
  value: {
    color: colors.text,
    fontSize: fontSize.md,
  },
});
