import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
} from "react-native";
import { useGroup } from "../../../src/contexts/GroupContext";
import { apiGet, apiPost } from "../../../src/services/api";
import { GameCard } from "../../../src/components/GameCard";
import { Button } from "../../../src/components/Button";
import {
  ROUND_ORDER,
  gamesByRound,
  buildFeederMap,
  resolveMatchups,
  roundProgress,
} from "../../../src/utils/bracket-utils";
import { colors, fontSize, spacing, borderRadius } from "../../../src/theme";
import type {
  Tournament,
  GetTournamentResponse,
  Game,
  Round,
  BracketPick,
  UserBracket,
} from "@madness/shared";

const ROUND_LABELS: Record<Round, string> = {
  R64: "R64",
  R32: "R32",
  S16: "S16",
  E8: "E8",
  F4: "F4",
  CHAMPIONSHIP: "Final",
};

export default function BracketScreen() {
  const { groups, isLoading: groupsLoading, refreshGroups } = useGroup();

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [picks, setPicks] = useState<Record<string, BracketPick>>({});
  const [existingBracket, setExistingBracket] = useState<UserBracket | null>(
    null
  );
  const [activeRound, setActiveRound] = useState<Round>("R64");
  const [fetchingBracket, setFetchingBracket] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch groups on mount
  useEffect(() => {
    refreshGroups();
  }, []);

  // Auto-select first group
  useEffect(() => {
    if (groups.length > 0 && !selectedGroupId) {
      setSelectedGroupId(groups[0].id);
    }
  }, [groups]);

  // Fetch tournament + existing bracket when group changes
  useEffect(() => {
    if (!selectedGroupId) return;
    const group = groups.find((g) => g.id === selectedGroupId);
    if (!group) return;

    setFetchingBracket(true);
    setError(null);
    const fetchData = async () => {
      try {
        const { tournament: t } = await apiGet<GetTournamentResponse>(
          "/tournament"
        );
        setTournament(t);

        try {
          const { bracket } = await apiGet<{ bracket: UserBracket }>(
            `/groups/${selectedGroupId}/bracket`
          );
          setExistingBracket(bracket);
          setPicks(bracket.picks || {});
        } catch {
          // No existing bracket
          setExistingBracket(null);
          setPicks({});
        }
      } catch (e: any) {
        setTournament(null);
        setError(e.message || "Could not load tournament data");
      } finally {
        setFetchingBracket(false);
      }
    };
    fetchData();
  }, [selectedGroupId]);

  const feederMap = useMemo(
    () => (tournament ? buildFeederMap(tournament.games) : {}),
    [tournament]
  );

  const matchups = useMemo(
    () =>
      tournament
        ? resolveMatchups(tournament.games, tournament.teams, picks, feederMap)
        : {},
    [tournament, picks, feederMap]
  );

  const roundGames = useMemo(
    () => (tournament ? gamesByRound(tournament.games) : null),
    [tournament]
  );

  const handlePick = (gameId: string, teamId: string) => {
    setPicks((prev) => ({
      ...prev,
      [gameId]: { gameId, pickedTeamId: teamId },
    }));
  };

  const handleSubmit = async () => {
    if (!selectedGroupId) return;
    setSaving(true);
    try {
      const { bracket } = await apiPost<{ bracket: UserBracket }>(
        `/groups/${selectedGroupId}/bracket`,
        { picks }
      );
      setExistingBracket(bracket);
      Alert.alert("Saved", "Your bracket has been submitted!");
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to submit bracket");
    } finally {
      setSaving(false);
    }
  };

  // Still loading groups
  if (groupsLoading) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Loading...</Text>
      </View>
    );
  }

  // No groups state
  if (groups.length === 0) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>
          Join or create a group to fill out your bracket
        </Text>
      </View>
    );
  }

  // Fetching tournament/bracket data
  if (fetchingBracket) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Loading bracket...</Text>
      </View>
    );
  }

  // Error or no tournament data
  if (error || !tournament || !roundGames) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>
          {error || "No tournament data available yet"}
        </Text>
        <Button
          title="Retry"
          onPress={() => {
            setSelectedGroupId(null);
            setTimeout(() => setSelectedGroupId(groups[0]?.id ?? null), 0);
          }}
          variant="outline"
          style={{ marginTop: spacing.md }}
        />
      </View>
    );
  }

  const currentGames = roundGames[activeRound] || [];

  // Group current round's games by region
  const regions = [...new Set(currentGames.map((g) => g.region))];

  type ListItem =
    | { type: "header"; region: string }
    | { type: "game"; game: Game };

  const listData: ListItem[] = [];
  for (const region of regions) {
    listData.push({ type: "header", region });
    for (const game of currentGames.filter((g) => g.region === region)) {
      listData.push({ type: "game", game });
    }
  }

  const progress = roundProgress(activeRound, tournament.games, picks);

  return (
    <View style={styles.container}>
      {/* Group picker */}
      {groups.length > 1 && (
        <View style={styles.groupPicker}>
          {groups.map((g) => (
            <TouchableOpacity
              key={g.id}
              style={[
                styles.groupChip,
                g.id === selectedGroupId && styles.groupChipActive,
              ]}
              onPress={() => setSelectedGroupId(g.id)}
            >
              <Text
                style={[
                  styles.groupChipText,
                  g.id === selectedGroupId && styles.groupChipTextActive,
                ]}
                numberOfLines={1}
              >
                {g.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Round tabs */}
      <View style={styles.roundTabs}>
        {ROUND_ORDER.map((round) => {
          const rp = roundProgress(round, tournament.games, picks);
          const isActive = round === activeRound;
          const isComplete = rp.picked === rp.total && rp.total > 0;
          return (
            <TouchableOpacity
              key={round}
              style={[styles.roundTab, isActive && styles.roundTabActive]}
              onPress={() => setActiveRound(round)}
            >
              <Text
                style={[
                  styles.roundTabText,
                  isActive && styles.roundTabTextActive,
                  isComplete && styles.roundTabTextComplete,
                ]}
              >
                {ROUND_LABELS[round]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Progress bar */}
      <View style={styles.progressRow}>
        <Text style={styles.progressText}>
          {progress.picked}/{progress.total} picks
        </Text>
        <View style={styles.progressBar}>
          <View
            style={[
              styles.progressFill,
              {
                width:
                  progress.total > 0
                    ? `${(progress.picked / progress.total) * 100}%`
                    : "0%",
              },
            ]}
          />
        </View>
      </View>

      {/* Games list */}
      <FlatList
        data={listData}
        keyExtractor={(item, idx) =>
          item.type === "header" ? `h_${item.region}` : item.game.id
        }
        renderItem={({ item }) => {
          if (item.type === "header") {
            return (
              <Text style={styles.regionHeader}>{item.region}</Text>
            );
          }
          const game = item.game;
          const mu = matchups[game.id];
          return (
            <View style={styles.gameCardWrapper}>
              <GameCard
                topTeam={mu?.topTeam ?? null}
                bottomTeam={mu?.bottomTeam ?? null}
                pickedTeamId={picks[game.id]?.pickedTeamId ?? null}
                onPick={(teamId) => handlePick(game.id, teamId)}
              />
            </View>
          );
        }}
        contentContainerStyle={styles.listContent}
      />

      {/* Submit button */}
      <View style={styles.footer}>
        <Button
          title={existingBracket ? "Update Bracket" : "Submit Bracket"}
          onPress={handleSubmit}
          loading={saving}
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

  // Group picker
  groupPicker: {
    flexDirection: "row",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  groupChip: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors.border,
  },
  groupChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  groupChipText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
  },
  groupChipTextActive: {
    color: colors.text,
    fontWeight: "600",
  },

  // Round tabs
  roundTabs: {
    flexDirection: "row",
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
    gap: 4,
  },
  roundTab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.sm,
  },
  roundTabActive: {
    backgroundColor: colors.surfaceLight,
  },
  roundTabText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
  roundTabTextActive: {
    color: colors.text,
  },
  roundTabTextComplete: {
    color: colors.success,
  },

  // Progress
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  progressText: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
  },
  progressBar: {
    flex: 1,
    height: 4,
    backgroundColor: colors.border,
    borderRadius: 2,
  },
  progressFill: {
    height: 4,
    backgroundColor: colors.success,
    borderRadius: 2,
  },

  // List
  listContent: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  regionHeader: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  gameCardWrapper: {
    marginBottom: spacing.sm,
  },

  // Footer
  footer: {
    padding: spacing.md,
    paddingBottom: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
