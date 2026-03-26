import React, { useEffect, useMemo, useState, useCallback, useRef } from "react";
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
import { logger } from "../../../src/services/logger";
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
  getCurrentRound,
} from "../../../src/utils/bracket-utils";
import { useTournament } from "../../../src/hooks/useTournament";
import { useCountdown } from "../../../src/hooks/useCountdown";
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
  ScoringMatrix,
  GetUserBracketsResponse,
} from "@madness/shared";
import {
  calculateBracketScore,
  calculatePotentialBracketScore,
  calculateSurePickScore,
  getTournamentStartDate,
} from "@madness/shared";

const ROUND_LABELS: Record<Round, string> = {
  R64: "R64",
  R32: "R32",
  S16: "S16",
  E8: "E8",
  F4: "F4",
  CHAMPIONSHIP: "Final",
};

type ActiveTab = Round | "SURE_LOSERS";

export default function BracketEditorScreen() {
  const { id, bracketId: bracketIdParam } = useLocalSearchParams<{ id: string; bracketId?: string }>();
  const bracketId = bracketIdParam || id;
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
  const [scoringMatrix, setScoringMatrix] = useState<ScoringMatrix | null>(null);
  const [bracket, setBracket] = useState<UserBracket | null>(null);
  const [picks, setPicks] = useState<Record<string, BracketPick>>({});
  const [sureLosers, setSureLosers] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>("R64");
  const gamesListRef = useRef<FlatList>(null);
  const sureLoserListRef = useRef<FlatList>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repickMode, setRepickMode] = useState(false);

  const lockDate = useMemo(
    () => (tournament ? getTournamentStartDate(tournament.games) : null),
    [tournament]
  );

  const isLocked = tournament?.status !== "pre" ||
    (!testMode && lockDate != null && Date.now() >= lockDate.getTime());

  const { timeLeft, urgency } = useCountdown(!isLocked ? lockDate : null);

  const switchTab = useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
    gamesListRef.current?.scrollToOffset({ offset: 0, animated: false });
    sureLoserListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  // Default to current round when tournament data loads
  useEffect(() => {
    if (tournament && isLocked) {
      setActiveTab(getCurrentRound(tournament.games));
    }
  }, [tournament?.id]);

  const handleAutofill = () => {
    if (!tournament) return;
    Alert.alert(
      "Autofill Bracket",
      "Fill all remaining picks with the higher seed?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Autofill",
          onPress: () => {
            const newPicks: Record<string, BracketPick> = { ...picks };
            const byRound = gamesByRound(tournament.games);
            const feeder = buildFeederMap(tournament.games);

            for (const round of ROUND_ORDER) {
              for (const game of byRound[round]) {
                if (newPicks[game.id]) continue;

                let topTeam: Team | null = null;
                let bottomTeam: Team | null = null;

                if (round === "R64") {
                  topTeam = game.topTeamId ? tournament.teams[game.topTeamId] ?? null : null;
                  bottomTeam = game.bottomTeamId ? tournament.teams[game.bottomTeamId] ?? null : null;
                } else {
                  const feeders = feeder[game.id];
                  const topId = feeders?.topFeederGameId ? newPicks[feeders.topFeederGameId]?.pickedTeamId : null;
                  const bottomId = feeders?.bottomFeederGameId ? newPicks[feeders.bottomFeederGameId]?.pickedTeamId : null;
                  topTeam = topId ? tournament.teams[topId] ?? null : null;
                  bottomTeam = bottomId ? tournament.teams[bottomId] ?? null : null;
                }

                if (topTeam && bottomTeam) {
                  const winner = topTeam.seed <= bottomTeam.seed ? topTeam : bottomTeam;
                  newPicks[game.id] = { gameId: game.id, pickedTeamId: winner.id };
                } else if (topTeam) {
                  newPicks[game.id] = { gameId: game.id, pickedTeamId: topTeam.id };
                } else if (bottomTeam) {
                  newPicks[game.id] = { gameId: game.id, pickedTeamId: bottomTeam.id };
                }
              }
            }

            setPicks(newPicks);
          },
        },
      ]
    );
  };

  useEffect(() => {
    navigation.setOptions({
      headerRight: () =>
        !isLocked && tournament ? (
          <TouchableOpacity onPress={handleAutofill} style={{ paddingLeft: spacing.md }}>
            <Ionicons name="flash" size={22} color={colors.accent} />
          </TouchableOpacity>
        ) : null,
    });
  }, [isLocked, tournament, picks]);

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
      setPicks({ ...(found.picks || {}), ...(found.repicks || {}) });
      setSureLosers(found.sureLosers || []);
      navigation.setOptions({ title: found.name });

      // If bracket has a group, fetch surePickConfig and repickConfig
      if (found.groupId) {
        const { group } = await apiGet<GetGroupResponse>(
          `/groups/${found.groupId}`
        );
        setSurePickConfig(group.surePickConfig);
        setRepickConfig(group.repickConfig);
        setScoringMatrix(group.scoringMatrix);
      } else {
        setSurePickConfig(null);
        setRepickConfig(null);
        setScoringMatrix(null);
      }
    } catch (e: any) {
      logger.error("BracketEditor", "Failed to load bracket data", e);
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
  }, [tournament, isLocked, repickMode, predictedMatchups, actualMatchups]);

  // All S16+ games where current pick differs from original bracket pick
  const repickOverrides = useMemo(() => {
    if (!repickMode || !bracket || !tournament) return {};
    const overrides: Record<string, BracketPick> = {};
    for (const game of Object.values(tournament.games)) {
      if (game.round === "R64" || game.round === "R32") continue;
      const currentPick = picks[game.id];
      const originalPick = bracket.picks[game.id];
      if (currentPick && currentPick.pickedTeamId !== originalPick?.pickedTeamId) {
        overrides[game.id] = currentPick;
      }
    }
    return overrides;
  }, [repickMode, bracket, tournament, picks]);

  const roundGames = useMemo(
    () => (tournament ? gamesByRound(tournament.games) : null),
    [tournament]
  );

  const r64Games = useMemo(() => {
    if (!tournament) return [];
    return Object.values(tournament.games).filter((g) => g.round === "R64");
  }, [tournament]);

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

  const sureLoserTeams = useMemo(() => {
    if (!tournament) return [];

    // Exclude virtual play-in teams whose play-in game has resolved.
    // The pre-seed may map a play-in to the wrong R64 game, causing
    // both the virtual and real team to appear as sure loser options.
    const staleVirtualIds = new Set<string>();
    for (const game of Object.values(tournament.games)) {
      if (game.round === "PLAYIN" && game.status === "post" && game.winnerId) {
        staleVirtualIds.add(`team_playin_${game.gameIndex}`);
      }
    }

    const teams = Object.values(tournament.teams).filter(
      (t) => r64LoserTeamIds.has(t.id) && !staleVirtualIds.has(t.id)
    );
    return buildRegionList(teams);
  }, [tournament, r64LoserTeamIds]);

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

  // Use saved bracket data for score display — not the in-progress editing state
  const savedPicks = useMemo(() => {
    if (!bracket) return {};
    return { ...(bracket.picks || {}), ...(bracket.repicks || {}) };
  }, [bracket]);

  const scores = useMemo(() => {
    if (!isLocked || !tournament || !scoringMatrix || !surePickConfig) return null;
    const scorePicks = repickMode ? savedPicks : picks;
    const bracketScore = calculateBracketScore(scorePicks, tournament.games, tournament.teams, scoringMatrix);
    const savedSureLosers = bracket?.sureLosers || [];
    const surePickScore = calculateSurePickScore(savedSureLosers, tournament.games, surePickConfig);
    const totalScore = bracketScore + surePickScore;
    // Use current picks (including in-progress repicks) for potential score
    const potBracketScore = calculatePotentialBracketScore(picks, tournament.games, tournament.teams, scoringMatrix);
    const potentialScore = potBracketScore + surePickScore;
    return { totalScore, potentialScore };
  }, [isLocked, tournament, scoringMatrix, surePickConfig, repickMode, savedPicks, picks, bracket]);

  // Repick eligibility — allow editing existing repicks (limit enforced at submit)
  const repickEligible = useMemo(() => {
    if (!tournament || !bracket || !repickConfig?.enabled) return false;

    const games = Object.values(tournament.games);
    const r32Games = games.filter((g) => g.round === "R32");
    const s16Games = games.filter((g) => g.round === "S16");

    const allR32Complete = r32Games.length > 0 && r32Games.every((g) => g.status === "post");
    const noS16Started = s16Games.length > 0 && s16Games.every((g) => g.status === "pre");

    return allR32Complete && noS16Started;
  }, [tournament, bracket, repickConfig]);

  const handlePick = (gameId: string, teamId: string) => {
    if (isLocked && !repickMode) return;

    if (repickMode) {
      // In repick mode, only allow picks on S16+ rounds
      const game = tournament?.games[gameId];
      if (!game || game.round === "R64" || game.round === "R32") return;

      // Only allow picking teams from the user's predicted matchup that aren't eliminated
      const predicted = predictedMatchups[gameId];
      if (teamId !== predicted?.topTeam?.id && teamId !== predicted?.bottomTeam?.id) return;
      if (eliminatedTeamIds.has(teamId)) return;

      // Update picks and clear downstream picks that become invalid
      setPicks((prev) => {
        const next = { ...prev, [gameId]: { gameId, pickedTeamId: teamId } };
        const oldPick = prev[gameId];
        if (oldPick && oldPick.pickedTeamId !== teamId) {
          const clearTeamId = oldPick.pickedTeamId;
          const byRound = gamesByRound(tournament!.games);
          const roundIdx = ROUND_ORDER.indexOf(game.round);
          for (let i = roundIdx + 1; i < ROUND_ORDER.length; i++) {
            for (const g of byRound[ROUND_ORDER[i]]) {
              if (next[g.id]?.pickedTeamId === clearTeamId) {
                delete next[g.id];
              }
            }
          }
        }
        return next;
      });
      return;
    }

    setPicks((prev) => {
      const next = { ...prev, [gameId]: { gameId, pickedTeamId: teamId } };

      const game = tournament?.games[gameId];
      if (game) {
        const oldPick = prev[gameId];
        if (oldPick && oldPick.pickedTeamId !== teamId) {
          // Clear downstream picks that advanced the old winner
          const clearTeamId = oldPick.pickedTeamId;
          const byRound = gamesByRound(tournament!.games);
          const roundIdx = ROUND_ORDER.indexOf(game.round as Round);
          for (let i = roundIdx + 1; i < ROUND_ORDER.length; i++) {
            for (const g of byRound[ROUND_ORDER[i]]) {
              if (next[g.id]?.pickedTeamId === clearTeamId) {
                delete next[g.id];
              }
            }
          }
          // Remove old winner from sure losers if they were re-picked
          if (game.round === "R64" && game.topTeamId && game.bottomTeamId) {
            setSureLosers((sl) => sl.filter((id) => id !== teamId));
          }
        }
      }

      return next;
    });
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
      if (bracket?.groupId && sureLosersEnabled) {
        await apiPost(
          `/groups/${bracket.groupId}/bracket/${bracketId}/sure-picks`,
          {
            sureLosers: sureLosers,
          }
        );
      }

      Alert.alert("Saved", "Your bracket has been saved!");
    } catch (e: any) {
      logger.error("BracketEditor", "Failed to save bracket", e);
      Alert.alert("Error", e.message || "Failed to submit bracket");
    } finally {
      setSaving(false);
    }
  };

  const handleRepickUndo = () => {
    Alert.alert(
      "Undo Repicks",
      "This will clear all your saved repicks and restore your original bracket picks. Are you sure?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Undo Repicks",
          style: "destructive",
          onPress: async () => {
            if (!bracketId || !bracket?.groupId) return;
            setSaving(true);
            try {
              await apiPost(
                `/groups/${bracket.groupId}/bracket/${bracketId}/repicks`,
                { repicks: {} }
              );
              setRepickMode(false);
              await fetchData();
              Alert.alert("Done", "Your repicks have been cleared.");
            } catch (e: any) {
              logger.error("BracketEditor", "Failed to undo repicks", e);
              Alert.alert("Error", e.message || "Failed to undo repicks");
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  };

  const handleRepickSubmit = async () => {
    if (!bracketId || !bracket?.groupId) return;

    const repickCount = Object.keys(repickOverrides).length;
    if (repickCount === 0) {
      Alert.alert("No Changes", "You haven't made any repick changes.");
      return;
    }

    const allowed = repickConfig?.repickCount ?? 0;
    if (repickCount > allowed) {
      Alert.alert(
        "Too Many Repicks",
        `You can only make ${allowed} repick${allowed === 1 ? "" : "s"} but have ${repickCount} change${repickCount === 1 ? "" : "s"}.`
      );
      return;
    }

    setSaving(true);
    try {
      await apiPost(
        `/groups/${bracket.groupId}/bracket/${bracketId}/repicks`,
        { repicks: repickOverrides }
      );
      setRepickMode(false);
      // Refresh bracket data
      await fetchData();
      Alert.alert("Saved", "Your repicks have been saved!");
    } catch (e: any) {
      logger.error("BracketEditor", "Failed to save repicks", e);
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

  const isSureLosersTab = activeTab === "SURE_LOSERS";
  const activeRound: Round = isSureLosersTab ? "R64" : (activeTab as Round);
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

  const progress = isSureLosersTab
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

  const getPointsEarned = (game: Game): number | null => {
    if (!isLocked || game.status !== "post" || !game.winnerId) return null;
    if (!scoringMatrix || !tournament) return null;

    let points = 0;
    const pick = picks[game.id];
    if (pick?.pickedTeamId === game.winnerId) {
      const team = tournament.teams[pick.pickedTeamId];
      if (team) points += scoringMatrix[team.seed]?.[game.round] ?? 0;
    }
    if (sureLosers.includes(game.winnerId) && game.round !== "PLAYIN") {
      points -= Math.abs(surePickConfig?.sureLoserPenalty ?? 0);
    }
    return points;
  };

  return (
    <View style={styles.container}>
      {/* Round tabs + Sure Loser tab */}
      <View style={styles.roundTabs}>
        {ROUND_ORDER.filter(
          (round) => !repickMode || (round !== "R64" && round !== "R32")
        ).map((round) => {
          const rp = roundProgress(round, tournament.games, picks);
          const isActive = activeTab === round;
          const isComplete = rp.picked === rp.total && rp.total > 0;
          return (
            <TouchableOpacity
              key={round}
              style={[styles.roundTab, isActive && styles.roundTabActive]}
              onPress={() => switchTab(round)}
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
        {sureLosersEnabled && !isLocked && (
          <TouchableOpacity
            style={[
              styles.roundTab,
              isSureLosersTab && styles.roundTabActive,
            ]}
            onPress={() => switchTab("SURE_LOSERS")}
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
              Sure Losers
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Progress bar */}
      {!isLocked && (
        <View style={styles.progressRow}>
          <Text style={styles.progressText}>
            {isSureLosersTab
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

      {isLocked && scores && (
        <View style={styles.scoreBar}>
          <Text style={styles.scoreLabel}>Score: </Text>
          <Text style={styles.scoreValue}>{scores.totalScore}</Text>
          {scores.potentialScore > scores.totalScore && (
            <Text style={styles.scorePotential}> / {scores.potentialScore} pot</Text>
          )}
        </View>
      )}

      {isSureLosersTab ? (
        <FlatList
          ref={sureLoserListRef}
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
            const state = sureLosers.includes(team.id) ? "selected" : "none";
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
                Pick teams you think will lose in R64. If a sure loser wins any game, you lose {Math.abs(surePickConfig?.sureLoserPenalty ?? 0)} pts per win — the deeper they go, the more it hurts!
              </Text>
            )
          }
        />
      ) : (
        <FlatList
          ref={gamesListRef}
          data={gameListData}
          extraData={picks}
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

            // Sure loser badges for R64 games only
            const topSureLoser =
              game.round === "R64" && mu?.topTeam
                ? sureLosers.includes(mu.topTeam.id)
                : false;
            const bottomSureLoser =
              game.round === "R64" && mu?.bottomTeam
                ? sureLosers.includes(mu.bottomTeam.id)
                : false;

            // In repick mode, disable teams not in user's predicted matchup or already eliminated
            const isRepickGame = repickMode && game.round !== "R64" && game.round !== "R32";
            const topDisabled = isRepickGame && mu?.topTeam
              ? predicted?.topTeam?.id !== mu.topTeam.id || eliminatedTeamIds.has(mu.topTeam.id)
              : false;
            const bottomDisabled = isRepickGame && mu?.bottomTeam
              ? predicted?.bottomTeam?.id !== mu.bottomTeam.id || eliminatedTeamIds.has(mu.bottomTeam.id)
              : false;

            return (
              <View style={styles.gameCardWrapper}>
                <GameCard
                  topTeam={mu?.topTeam ?? null}
                  bottomTeam={mu?.bottomTeam ?? null}
                  pickedTeamId={picks[game.id]?.pickedTeamId ?? null}
                  onPick={(teamId) => handlePick(game.id, teamId)}
                  mode={gameMode}
                  pickResult={getPickResult(game)}
                  pointsEarned={getPointsEarned(game)}
                  topScore={game.topScore}
                  bottomScore={game.bottomScore}
                  gameStatus={game.status}
                  statusDetail={game.statusDetail}
                  gameDate={game.date}
                  topEliminated={
                    mu?.topTeam ? eliminatedTeamIds.has(mu.topTeam.id) : false
                  }
                  bottomEliminated={
                    mu?.bottomTeam ? eliminatedTeamIds.has(mu.bottomTeam.id) : false
                  }
                  predictedTopTeam={predictedTop}
                  predictedBottomTeam={predictedBottom}
                  topSureLoser={topSureLoser}
                  bottomSureLoser={bottomSureLoser}
                  topDisabled={topDisabled}
                  bottomDisabled={bottomDisabled}
                  repicked={!!repickOverrides[game.id]}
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
          {timeLeft && (
            <View
              style={[
                styles.lockWarning,
                urgency === "warning" && styles.lockWarningYellow,
                urgency === "critical" && styles.lockWarningRed,
              ]}
            >
              <Ionicons
                name="time-outline"
                size={14}
                color={urgency === "critical" ? colors.error : urgency === "warning" ? colors.warning : colors.textSecondary}
              />
              <Text
                style={[
                  styles.lockWarningText,
                  urgency === "warning" && { color: colors.warning },
                  urgency === "critical" && { color: colors.error },
                ]}
              >
                Brackets lock in {timeLeft}
              </Text>
            </View>
          )}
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
            title={(bracket?.repicksUsed ?? 0) > 0 ? "Edit Repicks" : "Make Repicks"}
            onPress={() => {
              setRepickMode(true);
              // Jump to S16 tab since that's the first editable round
              switchTab("S16");
            }}
            variant="outline"
          />
        </View>
      )}

      {repickMode && (
        <View style={styles.footer}>
          {(bracket?.repicksUsed ?? 0) > 0 && (
            <Button
              title="Undo Repicks"
              onPress={handleRepickUndo}
              variant="outline"
              loading={saving}
              style={{ marginBottom: spacing.sm }}
              textStyle={{ color: colors.error }}
            />
          )}
          <View style={styles.repickFooter}>
            <Button
              title="Cancel"
              onPress={() => {
                setRepickMode(false);
                // Restore original picks
                fetchData();
              }}
              variant="outline"
              style={{ flex: 1 }}
            />
            <View style={{ width: spacing.sm }} />
            <Button
              title={`Save Repicks (${Object.keys(repickOverrides).length}/${repickConfig?.repickCount ?? 0})`}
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

  // Score bar
  scoreBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  scoreLabel: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
  },
  scoreValue: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: "700",
  },
  scorePotential: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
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
  lockWarning: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    marginBottom: spacing.sm,
  },
  lockWarningYellow: {},
  lockWarningRed: {},
  lockWarningText: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
  repickFooter: {
    flexDirection: "row",
  },
});
