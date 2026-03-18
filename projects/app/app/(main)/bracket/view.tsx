import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
} from "react-native";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { apiGet } from "../../../src/services/api";
import { logger } from "../../../src/services/logger";
import { GameCard } from "../../../src/components/GameCard";
import {
  ROUND_ORDER,
  gamesByRound,
  buildFeederMap,
  resolveMatchups,
  resolveActualMatchups,
  getCurrentRound,
} from "../../../src/utils/bracket-utils";
import { useTournament } from "../../../src/hooks/useTournament";
import { colors, fontSize, spacing, borderRadius } from "../../../src/theme";
import type { Game, Team, Round, BracketPick, UserBracket, ScoringMatrix, SurePickConfig, GetGroupResponse } from "@madness/shared";
import {
  effectivePicks,
  calculateBracketScore,
  calculatePotentialBracketScore,
  calculateSurePickScore,
} from "@madness/shared";

const ROUND_LABELS: Record<Round, string> = {
  R64: "R64",
  R32: "R32",
  S16: "S16",
  E8: "E8",
  F4: "F4",
  CHAMPIONSHIP: "Final",
};

export default function BracketViewScreen() {
  const { bracketId, userId, groupId, bracketName } = useLocalSearchParams<{
    bracketId: string;
    userId: string;
    groupId: string;
    bracketName: string;
  }>();
  const navigation = useNavigation();
  const router = useRouter();
  const { tournament, loading: tournamentLoading } = useTournament();

  const [bracket, setBracket] = useState<UserBracket | null>(null);
  const [scoringMatrix, setScoringMatrix] = useState<ScoringMatrix | null>(null);
  const [surePickConfig, setSurePickConfig] = useState<SurePickConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Round>("R64");

  // Default to current round when tournament data loads
  useEffect(() => {
    if (tournament) {
      setActiveTab(getCurrentRound(tournament.games));
    }
  }, [tournament?.id]);

  useEffect(() => {
    navigation.setOptions({
      title: bracketName || "View Bracket",
      headerLeft: () => (
        <TouchableOpacity onPress={() => router.back()} style={{ paddingRight: spacing.md }}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, router, bracketName]);

  useEffect(() => {
    async function fetchBracket() {
      if (!bracketId || !userId || !groupId) return;
      setLoading(true);
      try {
        const [{ bracket: b }, { group }] = await Promise.all([
          apiGet<{ bracket: UserBracket }>(
            `/groups/${groupId}/bracket/${bracketId}/view?userId=${encodeURIComponent(userId)}`
          ),
          apiGet<GetGroupResponse>(`/groups/${groupId}`),
        ]);
        setBracket(b);
        setScoringMatrix(group.scoringMatrix);
        setSurePickConfig(group.surePickConfig);
      } catch (e: any) {
        logger.error("BracketView", "Failed to load bracket", e);
        setError(e.message || "Failed to load bracket");
      } finally {
        setLoading(false);
      }
    }
    fetchBracket();
  }, [bracketId, userId, groupId]);

  const picks = bracket ? effectivePicks(bracket) : {};
  const sureLosers = bracket?.sureLosers || [];

  const feederMap = useMemo(
    () => (tournament ? buildFeederMap(tournament.games) : {}),
    [tournament]
  );

  const predictedMatchups = useMemo(() => {
    if (!tournament) return {};
    return resolveMatchups(tournament.games, tournament.teams, picks, feederMap);
  }, [tournament, picks, feederMap]);

  const actualMatchups = useMemo(() => {
    if (!tournament) return {};
    return resolveActualMatchups(tournament.games, tournament.teams);
  }, [tournament]);

  const matchups = useMemo(() => {
    if (!tournament) return {};
    const isLocked = tournament.status !== "pre";
    if (!isLocked) return predictedMatchups;

    const merged: Record<string, { topTeam: Team | null; bottomTeam: Team | null }> = {};
    for (const game of Object.values(tournament.games)) {
      const actual = actualMatchups[game.id];
      const predicted = predictedMatchups[game.id];

      if (game.status === "post" || game.status === "in") {
        merged[game.id] = actual;
      } else {
        merged[game.id] = {
          topTeam: actual?.topTeam ?? predicted?.topTeam ?? null,
          bottomTeam: actual?.bottomTeam ?? predicted?.bottomTeam ?? null,
        };
      }
    }
    return merged;
  }, [tournament, predictedMatchups, actualMatchups]);

  const roundGames = useMemo(
    () => (tournament ? gamesByRound(tournament.games) : null),
    [tournament]
  );

  const eliminatedTeamIds = useMemo(() => {
    if (!tournament) return new Set<string>();
    const eliminated = new Set<string>();
    for (const game of Object.values(tournament.games)) {
      if (game.status === "post" && game.winnerId) {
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

  const scores = useMemo(() => {
    if (!tournament || tournament.status === "pre" || !scoringMatrix || !surePickConfig || !bracket) return null;
    const p = effectivePicks(bracket);
    const bracketScore = calculateBracketScore(p, tournament.games, tournament.teams, scoringMatrix);
    const surePickScore = calculateSurePickScore(bracket.sureLosers || [], tournament.games, surePickConfig);
    const totalScore = bracketScore + surePickScore;
    const potBracketScore = calculatePotentialBracketScore(p, tournament.games, tournament.teams, scoringMatrix);
    const potentialScore = potBracketScore + surePickScore;
    return { totalScore, potentialScore };
  }, [tournament, scoringMatrix, surePickConfig, bracket]);

  const isLoadingAll = loading || tournamentLoading;

  if (isLoadingAll) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Loading bracket...</Text>
      </View>
    );
  }

  if (error || !tournament || !roundGames || !bracket) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>
          {error || "No bracket data available"}
        </Text>
      </View>
    );
  }

  const currentGames = roundGames[activeTab] || [];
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

  const getPickResult = (game: Game): "correct" | "incorrect" | null => {
    if (game.status !== "post" || !game.winnerId) return null;
    const pick = picks[game.id];
    if (!pick) return null;
    return pick.pickedTeamId === game.winnerId ? "correct" : "incorrect";
  };

  const getPointsEarned = (game: Game): number | null => {
    if (game.status !== "post" || !game.winnerId) return null;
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
      {/* Round tabs */}
      <View style={styles.roundTabs}>
        {ROUND_ORDER.map((round) => {
          const isActive = activeTab === round;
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
                ]}
              >
                {ROUND_LABELS[round]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {scores && (
        <View style={styles.scoreBar}>
          <Text style={styles.scoreLabel}>Score: </Text>
          <Text style={styles.scoreValue}>{scores.totalScore}</Text>
          {scores.potentialScore > scores.totalScore && (
            <Text style={styles.scorePotential}> / {scores.potentialScore} pot</Text>
          )}
        </View>
      )}

      <FlatList
        data={gameListData}
        keyExtractor={(item) =>
          item.type === "header" ? `h_${item.region}` : item.game.id
        }
        renderItem={({ item }) => {
          if (item.type === "header") {
            return <Text style={styles.regionHeader}>{item.region}</Text>;
          }
          const game = item.game;
          const mu = matchups[game.id];

          const predicted = predictedMatchups[game.id];
          const predictedTop =
            predicted?.topTeam && predicted.topTeam.id !== mu?.topTeam?.id
              ? predicted.topTeam
              : undefined;
          const predictedBottom =
            predicted?.bottomTeam && predicted.bottomTeam.id !== mu?.bottomTeam?.id
              ? predicted.bottomTeam
              : undefined;

          const topSureLoser =
            game.round === "R64" && mu?.topTeam
              ? sureLosers.includes(mu.topTeam.id)
              : false;
          const bottomSureLoser =
            game.round === "R64" && mu?.bottomTeam
              ? sureLosers.includes(mu.bottomTeam.id)
              : false;

          return (
            <View style={styles.gameCardWrapper}>
              <GameCard
                topTeam={mu?.topTeam ?? null}
                bottomTeam={mu?.bottomTeam ?? null}
                pickedTeamId={picks[game.id]?.pickedTeamId ?? null}
                onPick={() => {}}
                mode="locked"
                pickResult={getPickResult(game)}
                pointsEarned={getPointsEarned(game)}
                topScore={game.topScore}
                bottomScore={game.bottomScore}
                gameStatus={game.status}
                statusDetail={game.statusDetail}
                topEliminated={game.topTeamId ? eliminatedTeamIds.has(game.topTeamId) : false}
                bottomEliminated={game.bottomTeamId ? eliminatedTeamIds.has(game.bottomTeamId) : false}
                predictedTopTeam={predictedTop}
                predictedBottomTeam={predictedBottom}
                topSureLoser={topSureLoser}
                bottomSureLoser={bottomSureLoser}
              />
            </View>
          );
        }}
        contentContainerStyle={styles.listContent}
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
});
