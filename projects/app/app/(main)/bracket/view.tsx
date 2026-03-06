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
import { GameCard } from "../../../src/components/GameCard";
import {
  ROUND_ORDER,
  gamesByRound,
  buildFeederMap,
  resolveMatchups,
  resolveActualMatchups,
} from "../../../src/utils/bracket-utils";
import { useTournament } from "../../../src/hooks/useTournament";
import { colors, fontSize, spacing, borderRadius } from "../../../src/theme";
import type { Game, Team, Round, BracketPick, UserBracket } from "@madness/shared";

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Round>("R64");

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
        const { bracket: b } = await apiGet<{ bracket: UserBracket }>(
          `/groups/${groupId}/bracket/${bracketId}/view?userId=${encodeURIComponent(userId)}`
        );
        setBracket(b);
      } catch (e: any) {
        setError(e.message || "Failed to load bracket");
      } finally {
        setLoading(false);
      }
    }
    fetchBracket();
  }, [bracketId, userId, groupId]);

  const picks = bracket?.picks || {};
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
