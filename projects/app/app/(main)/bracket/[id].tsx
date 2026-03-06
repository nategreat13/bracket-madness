import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
} from "react-native";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { apiGet, apiPost, apiPut } from "../../../src/services/api";
import { GameCard } from "../../../src/components/GameCard";
import { SurePickCard } from "../../../src/components/SurePickCard";
import { Button } from "../../../src/components/Button";
import {
  ROUND_ORDER,
  gamesByRound,
  buildFeederMap,
  resolveMatchups,
  resolveActualMatchups,
  roundProgress,
} from "../../../src/utils/bracket-utils";
import { useTournament } from "../../../src/hooks/useTournament";
import { useTestMode } from "../../../src/contexts/TestModeContext";
import { colors, fontSize, spacing, borderRadius } from "../../../src/theme";
import type {
  GetGroupResponse,
  Game,
  Team,
  Round,
  BracketPick,
  UserBracket,
  SurePickConfig,
  RepickConfig,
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

type ActiveTab = Round | "SURE_WINNERS" | "SURE_LOSERS";

export default function BracketEditorScreen() {
  const { id: bracketId } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const { tournament, loading: tournamentLoading, error: tournamentError } = useTournament();
  const { testMode } = useTestMode();

  useEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <TouchableOpacity onPress={() => router.back()} style={{ paddingRight: spacing.md }}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, router]);

  const [surePickConfig, setSurePickConfig] = useState<SurePickConfig | null>(
    null
  );
  const [repickConfig, setRepickConfig] = useState<RepickConfig | null>(null);
  const [bracket, setBracket] = useState<UserBracket | null>(null);
  const [picks, setPicks] = useState<Record<string, BracketPick>>({});
  const [sureWinners, setSureWinners] = useState<string[]>([]);
  const [sureLosers, setSureLosers] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>("R64");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repickMode, setRepickMode] = useState(false);
  const [repickChanges, setRepickChanges] = useState<Record<string, BracketPick>>({});

  const isLocked = tournament?.status !== "pre";

  const fetchData = async () => {
    if (!bracketId) return;
    setLoading(true);
    setError(null);
    try {
      // Fetch all user brackets and find this one
      const { brackets } = await apiGet<GetUserBracketsResponse>("/brackets");
      const found = brackets.find((b) => b.id === bracketId);
      if (!found) {
        setError("Bracket not found");
        return;
      }

      setBracket(found);
      setPicks(found.picks || {});
      setSureWinners(found.sureWinners || []);
      setSureLosers(found.sureLosers || []);
      navigation.setOptions({ title: found.name });

      // If bracket has a group, fetch surePickConfig and repickConfig
      if (found.groupId) {
        const { group } = await apiGet<GetGroupResponse>(
          `/groups/${found.groupId}`
        );
        setSurePickConfig(group.surePickConfig);
        setRepickConfig(group.repickConfig);
      } else {
        setSurePickConfig(null);
        setRepickConfig(null);
      }
    } catch (e: any) {
      setError(e.message || "Could not load bracket data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [bracketId, testMode]);

  const feederMap = useMemo(
    () => (tournament ? buildFeederMap(tournament.games) : {}),
    [tournament]
  );

  // Always compute predicted matchups (from user picks)
  const predictedMatchups = useMemo(() => {
    if (!tournament) return {};
    return resolveMatchups(tournament.games, tournament.teams, picks, feederMap);
  }, [tournament, picks, feederMap]);

  // Compute actual matchups (from game data) when locked
  const actualMatchups = useMemo(() => {
    if (!tournament || !isLocked) return {};
    return resolveActualMatchups(tournament.games, tournament.teams);
  }, [tournament, isLocked]);

  // Merge: in edit mode use predicted; in locked mode, per-game merge
  const matchups = useMemo(() => {
    if (!tournament) return {};
    if (!isLocked) return predictedMatchups;

    const merged: Record<string, { topTeam: Team | null; bottomTeam: Team | null }> = {};
    for (const game of Object.values(tournament.games)) {
      const actual = actualMatchups[game.id];
      const predicted = predictedMatchups[game.id];

      if (game.status === "post" || game.status === "in") {
        // Live/final: show actual teams
        merged[game.id] = actual;
      } else {
        // Pre game: use actual team if known, fall back to predicted
        merged[game.id] = {
          topTeam: actual?.topTeam ?? predicted?.topTeam ?? null,
          bottomTeam: actual?.bottomTeam ?? predicted?.bottomTeam ?? null,
        };
      }
    }
    return merged;
  }, [tournament, isLocked, predictedMatchups, actualMatchups]);

  const roundGames = useMemo(
    () => (tournament ? gamesByRound(tournament.games) : null),
    [tournament]
  );

  const r64Games = useMemo(() => {
    if (!tournament) return [];
    return Object.values(tournament.games).filter((g) => g.round === "R64");
  }, [tournament]);

  const r64WinnerTeamIds = useMemo(() => {
    const ids = new Set<string>();
    for (const game of r64Games) {
      const pick = picks[game.id];
      if (pick) {
        ids.add(pick.pickedTeamId);
      }
    }
    return ids;
  }, [r64Games, picks]);

  const r64LoserTeamIds = useMemo(() => {
    const ids = new Set<string>();
    for (const game of r64Games) {
      const pick = picks[game.id];
      if (pick && game.topTeamId && game.bottomTeamId) {
        const loserId =
          pick.pickedTeamId === game.topTeamId
            ? game.bottomTeamId
            : game.topTeamId;
        ids.add(loserId);
      }
    }
    return ids;
  }, [r64Games, picks]);

  const sureWinnerTeams = useMemo(() => {
    if (!tournament) return [];
    const teams = Object.values(tournament.teams).filter((t) =>
      r64WinnerTeamIds.has(t.id)
    );
    return buildRegionList(teams);
  }, [tournament, r64WinnerTeamIds]);

  const sureLoserTeams = useMemo(() => {
    if (!tournament) return [];
    const teams = Object.values(tournament.teams).filter((t) =>
      r64LoserTeamIds.has(t.id)
    );
    return buildRegionList(teams);
  }, [tournament, r64LoserTeamIds]);

  const sureWinnersEnabled = surePickConfig?.sureWinnersEnabled ?? false;
  const sureLosersEnabled = surePickConfig?.sureLosersEnabled ?? false;

  // Compute eliminated team IDs — any team that lost a completed game
  const eliminatedTeamIds = useMemo(() => {
    if (!tournament) return new Set<string>();
    const eliminated = new Set<string>();
    for (const game of Object.values(tournament.games)) {
      if (game.status === "post" && game.winnerId) {
        // The loser is whichever team isn't the winner
        if (game.topTeamId && game.topTeamId !== game.winnerId) {
          eliminated.add(game.topTeamId);
        }
        if (game.bottomTeamId && game.bottomTeamId !== game.winnerId) {
          eliminated.add(game.bottomTeamId);
        }
      }
    }
    return eliminated;
  }, [tournament]);

  // Repick eligibility
  const repickEligible = useMemo(() => {
    if (!tournament || !bracket || !repickConfig?.enabled) return false;
    if ((bracket.repicksUsed ?? 0) >= repickConfig.repickCount) return false;

    const games = Object.values(tournament.games);
    const r32Games = games.filter((g) => g.round === "R32");
    const s16Games = games.filter((g) => g.round === "S16");

    const allR32Complete = r32Games.length > 0 && r32Games.every((g) => g.status === "post");
    const noS16Started = s16Games.every((g) => g.status === "pre");

    return allR32Complete && noS16Started;
  }, [tournament, bracket, repickConfig]);

  const handlePick = (gameId: string, teamId: string) => {
    if (isLocked && !repickMode) return;

    if (repickMode) {
      // In repick mode, only allow picks on S16+ rounds
      const game = tournament?.games[gameId];
      if (!game || game.round === "R64" || game.round === "R32") return;

      setRepickChanges((prev) => ({
        ...prev,
        [gameId]: { gameId, pickedTeamId: teamId },
      }));
      setPicks((prev) => ({ ...prev, [gameId]: { gameId, pickedTeamId: teamId } }));
      return;
    }

    setPicks((prev) => {
      const next = { ...prev, [gameId]: { gameId, pickedTeamId: teamId } };

      const game = r64Games.find((g) => g.id === gameId);
      if (game && game.topTeamId && game.bottomTeamId) {
        const oldPick = prev[gameId];
        if (oldPick && oldPick.pickedTeamId !== teamId) {
          setSureWinners((sw) =>
            sw.filter((id) => id !== oldPick.pickedTeamId)
          );
          setSureLosers((sl) => sl.filter((id) => id !== teamId));
        }
      }

      return next;
    });
  };

  const handleSureWinnerToggle = (teamId: string) => {
    const isSelected = sureWinners.includes(teamId);
    if (isSelected) {
      setSureWinners((prev) => prev.filter((id) => id !== teamId));
    } else if (sureWinners.length < (surePickConfig?.sureWinnerCount ?? 0)) {
      setSureWinners((prev) => [...prev, teamId]);
    }
  };

  const handleSureLoserToggle = (teamId: string) => {
    const isSelected = sureLosers.includes(teamId);
    if (isSelected) {
      setSureLosers((prev) => prev.filter((id) => id !== teamId));
    } else if (sureLosers.length < (surePickConfig?.sureLoserCount ?? 0)) {
      setSureLosers((prev) => [...prev, teamId]);
    }
  };

  const handleSubmit = async () => {
    if (!bracketId) return;
    setSaving(true);
    try {
      // Save picks via standalone route
      const { bracket: updated } = await apiPut<{ bracket: UserBracket }>(
        `/brackets/${bracketId}`,
        { picks }
      );
      setBracket(updated);

      // Save sure picks via group route (only if assigned to a group)
      if (bracket?.groupId && (sureWinnersEnabled || sureLosersEnabled)) {
        await apiPost(
          `/groups/${bracket.groupId}/bracket/${bracketId}/sure-picks`,
          {
            sureWinners: sureWinnersEnabled ? sureWinners : [],
            sureLosers: sureLosersEnabled ? sureLosers : [],
          }
        );
      }

      Alert.alert("Saved", "Your bracket has been saved!");
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to submit bracket");
    } finally {
      setSaving(false);
    }
  };

  const handleRepickSubmit = async () => {
    if (!bracketId || !bracket?.groupId) return;
    setSaving(true);
    try {
      await apiPost(
        `/groups/${bracket.groupId}/bracket/${bracketId}/repicks`,
        { picks: repickChanges }
      );
      setRepickMode(false);
      setRepickChanges({});
      // Refresh bracket data
      await fetchData();
      Alert.alert("Saved", "Your repicks have been saved!");
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to save repicks");
    } finally {
      setSaving(false);
    }
  };

  const isLoadingAll = loading || tournamentLoading;

  if (isLoadingAll) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Loading bracket...</Text>
      </View>
    );
  }

  if (error || tournamentError || !tournament || !roundGames) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>
          {error || tournamentError || "No tournament data available yet"}
        </Text>
        <Button
          title="Retry"
          onPress={fetchData}
          variant="outline"
          style={{ marginTop: spacing.md }}
        />
      </View>
    );
  }

  const isSureWinnersTab = activeTab === "SURE_WINNERS";
  const isSureLosersTab = activeTab === "SURE_LOSERS";
  const isSureTab = isSureWinnersTab || isSureLosersTab;
  const activeRound: Round = isSureTab ? "R64" : (activeTab as Round);
  const currentGames = roundGames[activeRound] || [];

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

  const progress = isSureWinnersTab
    ? {
        picked: sureWinners.length,
        total: surePickConfig?.sureWinnerCount ?? 0,
      }
    : isSureLosersTab
      ? {
          picked: sureLosers.length,
          total: surePickConfig?.sureLoserCount ?? 0,
        }
      : roundProgress(activeRound, tournament.games, picks);

  // Determine GameCard mode for current round
  const getGameMode = (game: Game): "edit" | "locked" => {
    if (!isLocked) return "edit";
    if (repickMode && game.round !== "R64" && game.round !== "R32") {
      return "edit";
    }
    return "locked";
  };

  const getPickResult = (game: Game): "correct" | "incorrect" | null => {
    if (!isLocked || game.status !== "post" || !game.winnerId) return null;
    const pick = picks[game.id];
    if (!pick) return null;
    return pick.pickedTeamId === game.winnerId ? "correct" : "incorrect";
  };

  return (
    <View style={styles.container}>
      {/* Round tabs + Sure Winner/Loser tabs */}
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
        {sureWinnersEnabled && !isLocked && (
          <TouchableOpacity
            style={[
              styles.roundTab,
              isSureWinnersTab && styles.roundTabActive,
            ]}
            onPress={() => setActiveTab("SURE_WINNERS")}
          >
            <Text
              style={[
                styles.roundTabText,
                isSureWinnersTab && styles.roundTabTextActive,
                sureWinners.length === (surePickConfig?.sureWinnerCount ?? 0) &&
                  sureWinners.length > 0 &&
                  styles.roundTabTextComplete,
              ]}
            >
              Sure W
            </Text>
          </TouchableOpacity>
        )}
        {sureLosersEnabled && !isLocked && (
          <TouchableOpacity
            style={[
              styles.roundTab,
              isSureLosersTab && styles.roundTabActive,
            ]}
            onPress={() => setActiveTab("SURE_LOSERS")}
          >
            <Text
              style={[
                styles.roundTabText,
                isSureLosersTab && styles.roundTabTextActive,
                sureLosers.length === (surePickConfig?.sureLoserCount ?? 0) &&
                  sureLosers.length > 0 &&
                  styles.roundTabTextComplete,
              ]}
            >
              Sure L
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Progress bar */}
      {!isLocked && (
        <View style={styles.progressRow}>
          <Text style={styles.progressText}>
            {isSureTab
              ? `${progress.picked}/${progress.total}`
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
      )}

      {isSureWinnersTab ? (
        <FlatList
          data={sureWinnerTeams}
          keyExtractor={(item) =>
            item.type === "header" ? `h_${item.region}` : item.team.id
          }
          renderItem={({ item }) => {
            if (item.type === "header") {
              return (
                <Text style={styles.regionHeader}>{item.region}</Text>
              );
            }
            const team = item.team;
            const state = sureWinners.includes(team.id) ? "winner" : "none";
            return (
              <SurePickCard
                team={team}
                state={state}
                onToggle={handleSureWinnerToggle}
              />
            );
          }}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            sureWinnerTeams.length === 0 ? (
              <Text style={styles.surePickHint}>
                Fill out your R64 picks first — teams you pick to win will
                appear here
              </Text>
            ) : (
              <Text style={styles.surePickHint}>
                Tap to select your sure winners
              </Text>
            )
          }
        />
      ) : isSureLosersTab ? (
        <FlatList
          data={sureLoserTeams}
          keyExtractor={(item) =>
            item.type === "header" ? `h_${item.region}` : item.team.id
          }
          renderItem={({ item }) => {
            if (item.type === "header") {
              return (
                <Text style={styles.regionHeader}>{item.region}</Text>
              );
            }
            const team = item.team;
            const state = sureLosers.includes(team.id) ? "loser" : "none";
            return (
              <SurePickCard
                team={team}
                state={state}
                onToggle={handleSureLoserToggle}
              />
            );
          }}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            sureLoserTeams.length === 0 ? (
              <Text style={styles.surePickHint}>
                Fill out your R64 picks first — teams you pick to lose will
                appear here
              </Text>
            ) : (
              <Text style={styles.surePickHint}>
                Tap to select your sure losers
              </Text>
            )
          }
        />
      ) : (
        <FlatList
          data={gameListData}
          keyExtractor={(item) =>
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
            const gameMode = getGameMode(game);

            // In locked mode, compute predicted teams that differ from displayed
            const predicted = isLocked ? predictedMatchups[game.id] : null;
            const predictedTop =
              predicted?.topTeam && predicted.topTeam.id !== mu?.topTeam?.id
                ? predicted.topTeam
                : undefined;
            const predictedBottom =
              predicted?.bottomTeam && predicted.bottomTeam.id !== mu?.bottomTeam?.id
                ? predicted.bottomTeam
                : undefined;

            // Sure pick badges for R64 games only
            const topSurePick =
              game.round === "R64" && mu?.topTeam
                ? sureWinners.includes(mu.topTeam.id)
                  ? ("winner" as const)
                  : sureLosers.includes(mu.topTeam.id)
                    ? ("loser" as const)
                    : null
                : null;
            const bottomSurePick =
              game.round === "R64" && mu?.bottomTeam
                ? sureWinners.includes(mu.bottomTeam.id)
                  ? ("winner" as const)
                  : sureLosers.includes(mu.bottomTeam.id)
                    ? ("loser" as const)
                    : null
                : null;

            return (
              <View style={styles.gameCardWrapper}>
                <GameCard
                  topTeam={mu?.topTeam ?? null}
                  bottomTeam={mu?.bottomTeam ?? null}
                  pickedTeamId={picks[game.id]?.pickedTeamId ?? null}
                  onPick={(teamId) => handlePick(game.id, teamId)}
                  mode={gameMode}
                  pickResult={getPickResult(game)}
                  topScore={game.topScore}
                  bottomScore={game.bottomScore}
                  gameStatus={game.status}
                  statusDetail={game.statusDetail}
                  topEliminated={
                    game.topTeamId ? eliminatedTeamIds.has(game.topTeamId) : false
                  }
                  bottomEliminated={
                    game.bottomTeamId
                      ? eliminatedTeamIds.has(game.bottomTeamId)
                      : false
                  }
                  predictedTopTeam={predictedTop}
                  predictedBottomTeam={predictedBottom}
                  topSurePick={topSurePick}
                  bottomSurePick={bottomSurePick}
                />
              </View>
            );
          }}
          contentContainerStyle={styles.listContent}
        />
      )}

      {/* Footer */}
      {!isLocked && (
        <View style={styles.footer}>
          <Button
            title="Save Bracket"
            onPress={handleSubmit}
            loading={saving}
          />
        </View>
      )}

      {isLocked && repickEligible && !repickMode && (
        <View style={styles.footer}>
          <Button
            title="Make Repicks"
            onPress={() => {
              setRepickMode(true);
              setRepickChanges({});
              // Jump to S16 tab since that's the first editable round
              setActiveTab("S16");
            }}
            variant="outline"
          />
        </View>
      )}

      {repickMode && (
        <View style={styles.footer}>
          <View style={styles.repickFooter}>
            <Button
              title="Cancel"
              onPress={() => {
                setRepickMode(false);
                setRepickChanges({});
                // Restore original picks
                fetchData();
              }}
              variant="outline"
              style={{ flex: 1 }}
            />
            <View style={{ width: spacing.sm }} />
            <Button
              title={`Save Repicks (${Object.keys(repickChanges).length})`}
              onPress={handleRepickSubmit}
              loading={saving}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      )}
    </View>
  );
}

function buildRegionList(teams: Team[]) {
  const regions = [...new Set(teams.map((t) => t.region))];
  const result: (
    | { type: "header"; region: string }
    | { type: "team"; team: Team }
  )[] = [];
  for (const region of regions) {
    const regionTeams = teams
      .filter((t) => t.region === region)
      .sort((a, b) => a.seed - b.seed);
    if (regionTeams.length > 0) {
      result.push({ type: "header", region });
      for (const team of regionTeams) {
        result.push({ type: "team", team });
      }
    }
  }
  return result;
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

  // Round tabs
  roundTabs: {
    flexDirection: "row",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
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
  repickFooter: {
    flexDirection: "row",
  },
});
