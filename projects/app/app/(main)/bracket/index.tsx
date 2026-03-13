import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useGroup } from "../../../src/contexts/GroupContext";
import { useTournament } from "../../../src/hooks/useTournament";
import { apiGet, apiPut, apiDelete } from "../../../src/services/api";
import { logger } from "../../../src/services/logger";
import { TextInputModal } from "../../../src/components/TextInputModal";
import { colors, fontSize, spacing, borderRadius } from "../../../src/theme";
import type { GetUserBracketsResponse, UserBracket } from "@madness/shared";
import {
  effectivePicks,
  calculateBracketScore,
  calculatePotentialBracketScore,
  calculateSurePickScore,
} from "@madness/shared";

export default function BracketListScreen() {
  const { groups } = useGroup();
  const { tournament } = useTournament();
  const router = useRouter();

  const [brackets, setBrackets] = useState<UserBracket[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [renameTarget, setRenameTarget] = useState<UserBracket | null>(null);

  const groupMap: Record<string, typeof groups[0]> = {};
  for (const g of groups) groupMap[g.id] = g;

  const fetchBrackets = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const { brackets: b } = await apiGet<GetUserBracketsResponse>("/brackets");
      setBrackets(b);
    } catch (e) {
      logger.error("BracketList", "Failed to fetch brackets", e);
      setFetchError(e instanceof Error ? e.message : "Failed to load brackets");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchBrackets();
    }, [fetchBrackets])
  );

  const handleRename = (bracket: UserBracket) => {
    setRenameTarget(bracket);
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchBrackets();
    setRefreshing(false);
  }, [fetchBrackets]);

  const doRename = async (bracket: UserBracket, newName: string) => {
    try {
      await apiPut(`/brackets/${bracket.id}`, { name: newName });
      setBrackets((prev) =>
        prev.map((b) =>
          b.id === bracket.id ? { ...b, name: newName } : b
        )
      );
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to rename bracket");
    }
  };

  const handleDelete = (bracket: UserBracket) => {
    Alert.alert(
      "Delete Bracket",
      `Are you sure you want to delete "${bracket.name}"? This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await apiDelete(`/brackets/${bracket.id}`);
              setBrackets((prev) => prev.filter((b) => b.id !== bracket.id));
            } catch (e: any) {
              Alert.alert("Error", e.message || "Failed to delete bracket");
            }
          },
        },
      ]
    );
  };

  const handleOpenBracket = (bracket: UserBracket) => {
    router.push({
      pathname: "/(main)/bracket/[id]",
      params: { id: bracket.id },
    });
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Loading brackets...</Text>
      </View>
    );
  }

  if (fetchError) {
    return (
      <View style={styles.centered}>
        <Text style={[styles.emptyText, { color: colors.error }]}>{fetchError}</Text>
        <TouchableOpacity
          style={{ marginTop: spacing.md, backgroundColor: colors.surfaceLight, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: borderRadius.md }}
          onPress={fetchBrackets}
        >
          <Text style={{ color: colors.text, fontSize: fontSize.md, fontWeight: "600" }}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={brackets}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        renderItem={({ item }) => {
          const group = item.groupId ? groupMap[item.groupId] : null;
          const subtitle = group ? group.name : item.groupId ? "Group" : "Not in a group";
          const showScores = tournament && tournament.status !== "pre" && group;
          let totalScore = 0;
          let potentialScore = 0;
          if (showScores) {
            const picks = effectivePicks(item);
            const bracketScore = calculateBracketScore(picks, tournament.games, tournament.teams, group.scoringMatrix);
            const surePickScore = calculateSurePickScore(item.sureLosers || [], tournament.games, group.surePickConfig);
            totalScore = bracketScore + surePickScore;
            const potBracketScore = calculatePotentialBracketScore(picks, tournament.games, tournament.teams, group.scoringMatrix);
            potentialScore = potBracketScore + surePickScore;
          }
          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => handleOpenBracket(item)}
              onLongPress={() => handleRename(item)}
              activeOpacity={0.7}
            >
              <View style={styles.cardContent}>
                <View style={styles.cardText}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.cardSubtitle} numberOfLines={1}>
                    {subtitle}
                  </Text>
                  {showScores && (
                    <Text style={styles.cardScore}>
                      {totalScore} pts
                      {potentialScore > totalScore && (
                        <Text style={styles.cardPotential}> / {potentialScore} pot</Text>
                      )}
                    </Text>
                  )}
                </View>
                <TouchableOpacity
                  style={styles.editButton}
                  onPress={() => handleRename(item)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons
                    name="pencil"
                    size={18}
                    color={colors.textSecondary}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.editButton}
                  onPress={() => handleDelete(item)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons
                    name="trash-outline"
                    size={18}
                    color={colors.error}
                  />
                </TouchableOpacity>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={colors.textMuted}
                />
              </View>
            </TouchableOpacity>
          );
        }}
        contentContainerStyle={[
          styles.listContent,
          brackets.length === 0 && styles.listContentEmpty,
        ]}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>
              No brackets yet — go to a group to create one!
            </Text>
          </View>
        }
      />
      <TextInputModal
        visible={!!renameTarget}
        title="Rename Bracket"
        placeholder="Bracket name"
        defaultValue={renameTarget?.name || ""}
        onCancel={() => setRenameTarget(null)}
        onSubmit={(name) => {
          if (renameTarget) doRename(renameTarget, name);
          setRenameTarget(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  centered: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    textAlign: "center",
  },

  // List
  listContent: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  listContentEmpty: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyContainer: {
    alignItems: "center",
    padding: spacing.xl,
  },

  // Card
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardContent: {
    flexDirection: "row",
    alignItems: "center",
  },
  cardText: {
    flex: 1,
  },
  cardTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: "600",
  },
  cardSubtitle: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    marginTop: 2,
  },
  cardScore: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: "600",
    marginTop: 2,
  },
  cardPotential: {
    color: colors.textMuted,
    fontWeight: "400",
  },
  editButton: {
    padding: spacing.xs,
    marginRight: spacing.sm,
  },
});
