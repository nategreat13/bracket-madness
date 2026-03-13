import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type {
  Group,
  Tournament,
  UserBracket,
  LeaderboardEntry,
  WhatIfProbabilityResponse,
} from "@madness/shared";
import { colors, fontSize, spacing, borderRadius } from "../theme";
import { ROUND_ORDER } from "../utils/bracket-utils";
import { useWhatIfSimulator, type BracketEntry } from "../hooks/useWhatIfSimulator";
import { Button } from "./Button";
import { SectionCard } from "./SectionCard";
import { apiPost } from "../services/api";
import { logger } from "../services/logger";
import type { Round } from "@madness/shared";

function pct(value: number): string {
  return `${(value * 100).toFixed(0)}%`;
}

const ROUND_LABELS: Record<Round, string> = {
  R64: "R64",
  R32: "R32",
  S16: "Sweet 16",
  E8: "Elite 8",
  F4: "Final 4",
  CHAMPIONSHIP: "Final",
};

interface Props {
  group: Group;
  tournament: Tournament;
  allBrackets: UserBracket[];
  currentEntries: LeaderboardEntry[];
  userId: string;
}

export function WhatIfTab({
  group,
  tournament,
  allBrackets,
  currentEntries,
  userId,
}: Props) {
  const bracketEntries: BracketEntry[] = allBrackets.map(b => {
    const entry = currentEntries.find(e => e.bracketId === b.id);
    return {
      userId: b.userId,
      displayName: entry?.displayName || "Unknown",
      bracketId: b.id,
      bracketName: b.name,
      bracket: b,
      surePickScore: entry?.surePickScore || 0,
      propScore: entry?.propScore || 0,
      currentScore: entry?.totalScore || 0,
    };
  });

  const {
    whatIfPicks,
    whatIfMatchups,
    remainingByRound,
    simulatedLeaderboard,
    setWhatIfWinner,
    clearWhatIf,
  } = useWhatIfSimulator(
    tournament.games,
    tournament.teams,
    group.scoringMatrix,
    bracketEntries
  );

  const roundsWithGames = ROUND_ORDER.filter(r => remainingByRound[r]?.length > 0);
  const [selectedRound, setSelectedRound] = useState<Round>(roundsWithGames[0] || "R64");
  const [probData, setProbData] = useState<WhatIfProbabilityResponse | null>(null);
  const [probLoading, setProbLoading] = useState(true);
  const [probError, setProbError] = useState<string | null>(null);
  const [showLeaderboard, setShowLeaderboard] = useState(true);

  const roundGames = remainingByRound[selectedRound] || [];

  // Auto-fetch probabilities whenever what-if picks change
  const fetchProbabilities = useCallback(() => {
    setProbLoading(true);
    setProbError(null);
    apiPost<WhatIfProbabilityResponse>(
      `/groups/${group.id}/probabilities`,
      { whatIfPicks }
    )
      .then(setProbData)
      .catch((e) => {
        logger.error("WhatIfTab", "Failed to fetch probabilities", e);
        setProbError(e instanceof Error ? e.message : "Failed to load probabilities");
      })
      .finally(() => setProbLoading(false));
  }, [group.id, whatIfPicks]);

  useEffect(() => { fetchProbabilities(); }, [fetchProbabilities]);

  // Build probability lookup by bracketId
  const probMap: Record<string, { probFirst: number; probSecond: number; probThird: number }> = {};
  if (probData) {
    for (const p of probData.probabilities) {
      probMap[p.bracketId] = p;
    }
  }

  if (roundsWithGames.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>All games have been decided.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Simulated leaderboard — collapsible */}
      <TouchableOpacity
        style={styles.sectionHeader}
        onPress={() => setShowLeaderboard(!showLeaderboard)}
        activeOpacity={0.7}
      >
        <Text style={styles.sectionHeaderText}>Simulated Standings</Text>
        <Ionicons
          name={showLeaderboard ? "chevron-up" : "chevron-down"}
          size={18}
          color={colors.textMuted}
        />
      </TouchableOpacity>

      {showLeaderboard && (
        <SectionCard title="Leaderboard">
          <View style={styles.probHeader}>
            <View style={{ flex: 1 }} />
            <Text style={styles.probColHeader}>1st</Text>
            <Text style={styles.probColHeader}>2nd</Text>
            <Text style={styles.probColHeader}>3rd</Text>
          </View>
          {simulatedLeaderboard.map(entry => {
            const isOwn = entry.userId === userId;
            const prob = probMap[entry.bracketId];
            return (
              <View
                key={entry.bracketId}
                style={[styles.lbRow, isOwn && styles.lbRowOwn]}
              >
                <Text style={styles.lbRank}>{entry.rank}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.lbName}>{entry.displayName}</Text>
                  <View style={styles.lbSubRow}>
                    <Text style={styles.lbBracketName}>{entry.bracketName}</Text>
                    <Text style={styles.lbScore}> {entry.simulatedScore}</Text>
                    {entry.delta !== 0 && (
                      <Text style={[styles.lbDelta, entry.delta > 0 ? styles.deltaUp : styles.deltaDown]}>
                        {entry.delta > 0 ? " +" : " "}{entry.delta}
                      </Text>
                    )}
                  </View>
                </View>
                {prob ? (
                  <>
                    <Text style={[styles.probCol, prob.probFirst > 0 && styles.probHighlight]}>
                      {pct(prob.probFirst)}
                    </Text>
                    <Text style={styles.probCol}>{pct(prob.probSecond)}</Text>
                    <Text style={styles.probCol}>{pct(prob.probThird)}</Text>
                  </>
                ) : probLoading ? (
                  <ActivityIndicator size="small" color={colors.textMuted} style={{ width: 132 }} />
                ) : probError ? (
                  <Text style={[styles.probCol, { color: colors.error }]}>--</Text>
                ) : null}
              </View>
            );
          })}
          {simulatedLeaderboard.length === 0 && (
            <Text style={styles.emptyText}>No brackets to show</Text>
          )}
        </SectionCard>
      )}

      {/* Round tabs */}
      <View style={styles.roundBar}>
        {roundsWithGames.map(round => (
          <TouchableOpacity
            key={round}
            style={[styles.roundTab, selectedRound === round && styles.roundTabActive]}
            onPress={() => setSelectedRound(round)}
          >
            <Text
              style={[styles.roundTabText, selectedRound === round && styles.roundTabTextActive]}
            >
              {ROUND_LABELS[round]}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Game cards for selected round */}
      <SectionCard title={ROUND_LABELS[selectedRound]}>
        {roundGames.map(game => {
          const matchup = whatIfMatchups[game.id];
          const topTeam = matchup?.topTeamId ? tournament.teams[matchup.topTeamId] : null;
          const bottomTeam = matchup?.bottomTeamId ? tournament.teams[matchup.bottomTeamId] : null;
          const picked = whatIfPicks[game.id];

          return (
            <View key={game.id} style={styles.gameCard}>
              <TouchableOpacity
                style={[
                  styles.teamRow,
                  picked && picked === topTeam?.id && styles.teamSelected,
                ]}
                onPress={() => topTeam && setWhatIfWinner(game.id, topTeam.id)}
                disabled={!topTeam}
              >
                <Text style={styles.seed}>{topTeam?.seed ?? "?"}</Text>
                <Text style={[styles.teamName, !topTeam && styles.tbd]}>
                  {topTeam?.name ?? "TBD"}
                </Text>
                {picked && picked === topTeam?.id && <Text style={styles.checkmark}>W</Text>}
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.teamRow,
                  picked && picked === bottomTeam?.id && styles.teamSelected,
                ]}
                onPress={() => bottomTeam && setWhatIfWinner(game.id, bottomTeam.id)}
                disabled={!bottomTeam}
              >
                <Text style={styles.seed}>{bottomTeam?.seed ?? "?"}</Text>
                <Text style={[styles.teamName, !bottomTeam && styles.tbd]}>
                  {bottomTeam?.name ?? "TBD"}
                </Text>
                {picked && picked === bottomTeam?.id && <Text style={styles.checkmark}>W</Text>}
              </TouchableOpacity>
            </View>
          );
        })}
      </SectionCard>

      {/* Reset button */}
      {Object.keys(whatIfPicks).length > 0 && (
        <Button
          title="Reset What-If"
          onPress={clearWhatIf}
          variant="outline"
          style={{ marginBottom: spacing.md }}
        />
      )}

      <View style={{ height: spacing.xxl }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.md,
  },
  empty: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.xl,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontStyle: "italic",
    textAlign: "center",
  },
  probLoading: {
    padding: spacing.lg,
    alignItems: "center",
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.sm,
    marginBottom: spacing.xs,
  },
  sectionHeaderText: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: "700",
  },
  roundBar: {
    flexDirection: "row",
    marginBottom: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: 3,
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
  gameCard: {
    marginBottom: spacing.sm,
    borderRadius: borderRadius.sm,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  teamRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.bg,
  },
  teamSelected: {
    backgroundColor: colors.surfaceLight,
  },
  seed: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: "700",
    width: 24,
  },
  teamName: {
    color: colors.text,
    fontSize: fontSize.sm,
    flex: 1,
  },
  tbd: {
    color: colors.textMuted,
    fontStyle: "italic",
  },
  checkmark: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: "700",
  },
  lbRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  lbRowOwn: {
    backgroundColor: colors.surfaceLight,
    marginHorizontal: -spacing.md,
    paddingHorizontal: spacing.md,
  },
  lbRank: {
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: "700",
    width: 32,
  },
  lbName: {
    color: colors.text,
    fontSize: fontSize.sm,
  },
  lbSubRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  lbBracketName: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  lbScore: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: "700",
  },
  probHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  probColHeader: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: "600",
    width: 44,
    textAlign: "right",
  },
  probCol: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    width: 44,
    textAlign: "right",
  },
  probHighlight: {
    color: colors.accent,
    fontWeight: "700",
  },
  lbDelta: {
    fontSize: fontSize.xs,
  },
  deltaUp: {
    color: colors.success,
  },
  deltaDown: {
    color: colors.error,
  },
});
