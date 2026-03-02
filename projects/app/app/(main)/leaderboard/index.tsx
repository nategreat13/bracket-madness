import React, { useEffect, useState } from "react";
import { View, Text, FlatList, StyleSheet } from "react-native";
import { useGroup } from "../../../src/contexts/GroupContext";
import { apiGet } from "../../../src/services/api";
import { colors, fontSize, spacing, borderRadius } from "../../../src/theme";
import type { LeaderboardEntry, LeaderboardResponse } from "@madness/shared";

export default function LeaderboardScreen() {
  const { currentGroup } = useGroup();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);

  useEffect(() => {
    if (currentGroup) {
      apiGet<LeaderboardResponse>(`/groups/${currentGroup.id}/leaderboard`)
        .then(({ entries: e }) => setEntries(e))
        .catch(() => setEntries([]));
    }
  }, [currentGroup]);

  if (!currentGroup) {
    return (
      <View style={styles.container}>
        <Text style={styles.empty}>Select a group to view the leaderboard</Text>
      </View>
    );
  }

  const renderEntry = ({ item, index }: { item: LeaderboardEntry; index: number }) => (
    <View style={styles.row}>
      <Text style={styles.rank}>{index + 1}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{item.displayName}</Text>
        <Text style={styles.bracketName}>{item.bracketName}</Text>
      </View>
      <Text style={styles.score}>{item.totalScore}</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={entries}
        keyExtractor={(item) => item.bracketId}
        renderItem={renderEntry}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={styles.empty}>No scores yet</Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  list: {
    padding: spacing.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rank: {
    color: colors.accent,
    fontSize: fontSize.lg,
    fontWeight: "700",
    width: 40,
  },
  name: {
    color: colors.text,
    fontSize: fontSize.md,
  },
  bracketName: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  score: {
    color: colors.primary,
    fontSize: fontSize.lg,
    fontWeight: "700",
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    textAlign: "center",
    marginTop: spacing.xxl,
  },
});
