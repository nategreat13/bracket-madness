import React, { useEffect, useState, useCallback } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl } from "react-native";
import { useRouter } from "expo-router";
import { useGroup } from "../../../src/contexts/GroupContext";
import { Button } from "../../../src/components/Button";
import { colors, fontSize, spacing, borderRadius } from "../../../src/theme";
import type { Group } from "@madness/shared";

export default function GroupsList() {
  const { groups, isLoading, error: groupsError, refreshGroups } = useGroup();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    refreshGroups();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refreshGroups();
    setRefreshing(false);
  }, [refreshGroups]);

  const renderGroup = ({ item }: { item: Group }) => (
    <TouchableOpacity
      style={styles.card}
      onPress={() => router.push(`/(main)/groups/${item.id}`)}
    >
      <Text style={styles.groupName}>{item.name}</Text>
      <Text style={styles.groupCode}>Code: {item.inviteCode}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={groups}
        keyExtractor={(item) => item.id}
        renderItem={renderGroup}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        ListEmptyComponent={
          !isLoading ? (
            groupsError ? (
              <View style={{ alignItems: "center", marginTop: spacing.xxl }}>
                <Text style={[styles.empty, { color: colors.error, marginTop: 0 }]}>
                  {groupsError}
                </Text>
                <TouchableOpacity
                  style={{ marginTop: spacing.md, backgroundColor: colors.surfaceLight, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: borderRadius.md }}
                  onPress={refreshGroups}
                >
                  <Text style={{ color: colors.text, fontSize: fontSize.md, fontWeight: "600" }}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={styles.empty}>No groups yet. Create or join one!</Text>
            )
          ) : null
        }
      />
      <View style={styles.actions}>
        <Button
          title="Create Group"
          onPress={() => router.push("/(main)/groups/create")}
        />
        <Button
          title="Join Group"
          onPress={() => router.push("/(main)/groups/join")}
          variant="outline"
          style={{ marginTop: spacing.sm }}
        />
      </View>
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
    gap: spacing.sm,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  groupName: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: "600",
  },
  groupCode: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    marginTop: spacing.xs,
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    textAlign: "center",
    marginTop: spacing.xxl,
  },
  actions: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
});
