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
import { SurePickCard } from "../../../src/components/SurePickCard";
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
  Group,
  GetGroupResponse,
  Game,
  Team,
  Round,
  BracketPick,
  UserBracket,
  SurePickConfig,
  GetUserBracketsResponse,
} from "@madness/shared";

const ROUND_LABELS: Record<Round, string> = {
  R64: "R64",
  R32: "R32",
  S16: "S16",
  E8: "E8",
  F4: "F4",
  CHAMPIONSHIP: "Final",
};

type ActiveTab = Round | "SURE_PICKS";

export default function BracketScreen() {
  const { groups, isLoading: groupsLoading, refreshGroups } = useGroup();

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [surePickConfig, setSurePickConfig] = useState<SurePickConfig | null>(
    null
  );
  const [maxBrackets, setMaxBrackets] = useState(1);
  const [brackets, setBrackets] = useState<UserBracket[]>([]);
  const [activeBracketId, setActiveBracketId] = useState<string | null>(null);
  const [picks, setPicks] = useState<Record<string, BracketPick>>({});
  const [sureWinners, setSureWinners] = useState<string[]>([]);
  const [sureLosers, setSureLosers] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>("R64");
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

  // Load active bracket data into state
  const loadBracketIntoState = (bracket: UserBracket) => {
    setActiveBracketId(bracket.id);
    setPicks(bracket.picks || {});
    setSureWinners(bracket.sureWinners || []);
    setSureLosers(bracket.sureLosers || []);
  };

  // Fetch tournament + existing brackets + group config when group changes
  useEffect(() => {
    if (!selectedGroupId) return;
    const group = groups.find((g) => g.id === selectedGroupId);
    if (!group) return;

    setFetchingBracket(true);
    setError(null);
    const fetchData = async () => {
      try {
        // Fetch group details for surePickConfig and maxBracketsPerUser
        const { group: fullGroup } = await apiGet<GetGroupResponse>(
          `/groups/${selectedGroupId}`
        );
        setSurePickConfig(fullGroup.surePickConfig);
        setMaxBrackets(fullGroup.maxBracketsPerUser || 1);

        const { tournament: t } = await apiGet<GetTournamentResponse>(
          "/tournament"
        );
        setTournament(t);

        // Fetch all user brackets for this group
        const { brackets: userBrackets } = await apiGet<GetUserBracketsResponse>(
          `/groups/${selectedGroupId}/bracket`
        );
        setBrackets(userBrackets);

        if (userBrackets.length > 0) {
          loadBracketIntoState(userBrackets[0]);
        } else {
          setActiveBracketId(null);
          setPicks({});
          setSureWinners([]);
          setSureLosers([]);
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

  // All teams sorted by region then seed (for sure picks view)
  const teamsByRegion = useMemo(() => {
    if (!tournament) return [];
    const teams = Object.values(tournament.teams);
    const regions = [...new Set(teams.map((t) => t.region))];
    const result: { type: "header"; region: string }[] | { type: "team"; team: Team }[] = [];
    for (const region of regions) {
      (result as any[]).push({ type: "header", region });
      const regionTeams = teams
        .filter((t) => t.region === region)
        .sort((a, b) => a.seed - b.seed);
      for (const team of regionTeams) {
        (result as any[]).push({ type: "team", team });
      }
    }
    return result as ({ type: "header"; region: string } | { type: "team"; team: Team })[];
  }, [tournament]);

  const surePicksEnabled = surePickConfig?.enabled ?? false;

  const handlePick = (gameId: string, teamId: string) => {
    setPicks((prev) => ({
      ...prev,
      [gameId]: { gameId, pickedTeamId: teamId },
    }));
  };

  const handleSurePickToggle = (teamId: string) => {
    const isWinner = sureWinners.includes(teamId);
    const isLoser = sureLosers.includes(teamId);

    if (!isWinner && !isLoser) {
      // none → winner (if slots available)
      if (sureWinners.length < (surePickConfig?.sureWinnerCount ?? 0)) {
        setSureWinners((prev) => [...prev, teamId]);
      } else if (sureLosers.length < (surePickConfig?.sureLoserCount ?? 0)) {
        // winner slots full, try loser
        setSureLosers((prev) => [...prev, teamId]);
      }
    } else if (isWinner) {
      // winner → loser (if slots available)
      setSureWinners((prev) => prev.filter((id) => id !== teamId));
      if (sureLosers.length < (surePickConfig?.sureLoserCount ?? 0)) {
        setSureLosers((prev) => [...prev, teamId]);
      }
    } else {
      // loser → none
      setSureLosers((prev) => prev.filter((id) => id !== teamId));
    }
  };

  const handleSelectBracket = (bracket: UserBracket) => {
    loadBracketIntoState(bracket);
  };

  const handleCreateBracket = async () => {
    if (!selectedGroupId) return;
    if (brackets.length >= maxBrackets) {
      Alert.alert("Limit reached", `Maximum of ${maxBrackets} bracket(s) allowed`);
      return;
    }
    setSaving(true);
    try {
      const { bracket } = await apiPost<{ bracket: UserBracket }>(
        `/groups/${selectedGroupId}/bracket`,
        { picks: {} }
      );
      setBrackets((prev) => [...prev, bracket]);
      loadBracketIntoState(bracket);
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to create bracket");
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    if (!selectedGroupId || !activeBracketId) return;
    setSaving(true);
    try {
      const { bracket } = await apiPost<{ bracket: UserBracket }>(
        `/groups/${selectedGroupId}/bracket`,
        { picks, bracketId: activeBracketId }
      );
      // Update bracket in list
      setBrackets((prev) =>
        prev.map((b) => (b.id === bracket.id ? bracket : b))
      );

      // Also submit sure picks if enabled
      if (surePicksEnabled) {
        await apiPost(`/groups/${selectedGroupId}/bracket/${activeBracketId}/sure-picks`, {
          sureWinners,
          sureLosers,
        });
      }

      Alert.alert("Saved", "Your bracket has been saved!");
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

  const isSurePicksTab = activeTab === "SURE_PICKS";
  const activeRound: Round = isSurePicksTab ? "R64" : (activeTab as Round);
  const currentGames = roundGames[activeRound] || [];

  // Build bracket game list data
  const regions = [...new Set(currentGames.map((g) => g.region))];

  type GameListItem =
    | { type: "header"; region: string }
    | { type: "game"; game: Game };

  const gameListData: GameListItem[] = [];
  for (const region of regions) {
    gameListData.push({ type: "header", region });
    for (const game of currentGames.filter((g) => g.region === region)) {
      gameListData.push({ type: "game", game });
    }
  }

  const progress = isSurePicksTab
    ? {
        picked: sureWinners.length + sureLosers.length,
        total:
          (surePickConfig?.sureWinnerCount ?? 0) +
          (surePickConfig?.sureLoserCount ?? 0),
      }
    : roundProgress(activeRound, tournament.games, picks);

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

      {/* Bracket picker */}
      <View style={styles.bracketPicker}>
        {brackets.map((b) => (
          <TouchableOpacity
            key={b.id}
            style={[
              styles.bracketChip,
              b.id === activeBracketId && styles.bracketChipActive,
            ]}
            onPress={() => handleSelectBracket(b)}
          >
            <Text
              style={[
                styles.bracketChipText,
                b.id === activeBracketId && styles.bracketChipTextActive,
              ]}
              numberOfLines={1}
            >
              {b.name}
            </Text>
          </TouchableOpacity>
        ))}
        {brackets.length < maxBrackets && (
          <TouchableOpacity
            style={styles.bracketAddChip}
            onPress={handleCreateBracket}
          >
            <Text style={styles.bracketAddText}>+</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Round tabs + Sure Picks tab */}
      <View style={styles.roundTabs}>
        {ROUND_ORDER.map((round) => {
          const rp = roundProgress(round, tournament.games, picks);
          const isActive = activeTab === round;
          const isComplete = rp.picked === rp.total && rp.total > 0;
          return (
            <TouchableOpacity
              key={round}
              style={[styles.roundTab, isActive && styles.roundTabActive]}
              onPress={() => setActiveTab(round)}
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
        {surePicksEnabled && (
          <TouchableOpacity
            style={[
              styles.roundTab,
              isSurePicksTab && styles.roundTabActive,
            ]}
            onPress={() => setActiveTab("SURE_PICKS")}
          >
            <Text
              style={[
                styles.roundTabText,
                isSurePicksTab && styles.roundTabTextActive,
                sureWinners.length + sureLosers.length ===
                  (surePickConfig?.sureWinnerCount ?? 0) +
                    (surePickConfig?.sureLoserCount ?? 0) &&
                  sureWinners.length + sureLosers.length > 0 &&
                  styles.roundTabTextComplete,
              ]}
            >
              Sure
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Progress bar */}
      <View style={styles.progressRow}>
        <Text style={styles.progressText}>
          {isSurePicksTab
            ? `${sureWinners.length}W / ${sureLosers.length}L`
            : `${progress.picked}/${progress.total} picks`}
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

      {/* No bracket selected — prompt to create */}
      {!activeBracketId ? (
        <View style={styles.centered}>
          <Text style={styles.emptyText}>
            Tap "+" above to create your first bracket
          </Text>
        </View>
      ) : isSurePicksTab ? (
        /* Sure Picks list */
        <FlatList
          data={teamsByRegion}
          keyExtractor={(item, idx) =>
            item.type === "header" ? `h_${item.region}` : item.team.id
          }
          renderItem={({ item }) => {
            if (item.type === "header") {
              return (
                <Text style={styles.regionHeader}>{item.region}</Text>
              );
            }
            const team = item.team;
            const state = sureWinners.includes(team.id)
              ? "winner"
              : sureLosers.includes(team.id)
                ? "loser"
                : "none";
            return (
              <SurePickCard
                team={team}
                state={state as "none" | "winner" | "loser"}
                onToggle={handleSurePickToggle}
              />
            );
          }}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <Text style={styles.surePickHint}>
              Tap to cycle: Sure Winner → Sure Loser → None
            </Text>
          }
        />
      ) : (
        /* Games list */
        <FlatList
          data={gameListData}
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
      )}

      {/* Submit button */}
      {activeBracketId && (
        <View style={styles.footer}>
          <Button
            title="Save Bracket"
            onPress={handleSubmit}
            loading={saving}
          />
        </View>
      )}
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

  // Bracket picker
  bracketPicker: {
    flexDirection: "row",
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  bracketChip: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bracketChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  bracketChipText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
  },
  bracketChipTextActive: {
    color: colors.text,
    fontWeight: "600",
  },
  bracketAddChip: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  bracketAddText: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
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
  surePickHint: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    textAlign: "center",
    marginBottom: spacing.sm,
    fontStyle: "italic",
  },

  // Footer
  footer: {
    padding: spacing.md,
    paddingBottom: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
