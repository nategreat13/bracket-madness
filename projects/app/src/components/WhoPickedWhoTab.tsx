import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { colors, fontSize, spacing, borderRadius } from "../theme";
import { ROUND_ORDER } from "../utils/bracket-utils";
import { effectivePicks } from "@madness/shared";
import type { Tournament, UserBracket, Round, Game } from "@madness/shared";

const ROUND_LABELS: Record<Round, string> = {
  R64: "R64",
  R32: "R32",
  S16: "Sweet 16",
  E8: "Elite 8",
  F4: "Final 4",
  CHAMPIONSHIP: "Final",
};

interface Props {
  allBrackets: UserBracket[];
  tournament: Tournament;
}

export function WhoPickedWhoTab({ allBrackets, tournament }: Props) {
  // A round is available if it has started (at least one game not "pre")
  // or if it's the first round. This ensures we don't show future rounds
  // that have pre-populated team slots from seeding.
  const availableRounds = useMemo(() => {
    const allGames = Object.values(tournament.games);
    return ROUND_ORDER.filter((round) => {
      const roundGames = allGames.filter((g) => g.round === round);
      if (roundGames.length === 0) return false;
      // Round must have at least one non-pre game (it's started or finished)
      // OR be R64 (always available since teams are known from seeding)
      if (round === "R64") {
        return roundGames.every((g) => g.topTeamId != null && g.bottomTeamId != null);
      }
      return roundGames.some((g) => g.status !== "pre");
    });
  }, [tournament.games]);

  // Default to the latest available round (current/most recent)
  const defaultRound = useMemo(() => {
    if (availableRounds.length === 0) return "R64" as Round;
    // Find the latest round that has at least one non-post game (current round),
    // otherwise fall back to the last completed round
    for (let i = availableRounds.length - 1; i >= 0; i--) {
      const round = availableRounds[i];
      const roundGames = Object.values(tournament.games).filter(
        (g) => g.round === round
      );
      if (roundGames.some((g) => g.status !== "post")) return round;
    }
    return availableRounds[availableRounds.length - 1];
  }, [availableRounds, tournament.games]);

  const [selectedRound, setSelectedRound] = useState<Round | null>(null);
  const activeRound = selectedRound ?? defaultRound;

  const games = useMemo(() => {
    const roundGames = Object.values(tournament.games).filter(
      (g) => g.round === activeRound
    );
    roundGames.sort((a, b) => a.gameIndex - b.gameIndex);
    return roundGames;
  }, [tournament.games, activeRound]);

  const pickData = useMemo(() => {
    const result: Record<string, { topPickers: string[]; bottomPickers: string[] }> = {};

    for (const game of games) {
      const topPickers: string[] = [];
      const bottomPickers: string[] = [];

      for (const bracket of allBrackets) {
        const picks = effectivePicks(bracket);
        const pick = picks[game.id];
        if (!pick?.pickedTeamId) continue;

        const name = bracket.name || "Bracket";
        if (pick.pickedTeamId === game.topTeamId) {
          topPickers.push(name);
        } else if (pick.pickedTeamId === game.bottomTeamId) {
          bottomPickers.push(name);
        }
      }

      result[game.id] = { topPickers, bottomPickers };
    }

    return result;
  }, [games, allBrackets]);

  if (availableRounds.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyText}>No rounds available yet</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Round selector */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.roundBar}
      >
        {availableRounds.map((round) => (
          <TouchableOpacity
            key={round}
            style={[styles.roundTab, activeRound === round && styles.roundTabActive]}
            onPress={() => setSelectedRound(round)}
          >
            <Text
              style={[styles.roundTabText, activeRound === round && styles.roundTabTextActive]}
            >
              {ROUND_LABELS[round]}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Game cards */}
      {games.map((game) => {
        const data = pickData[game.id];
        if (!data) return null;

        const topTeam = game.topTeamId ? tournament.teams[game.topTeamId] : null;
        const bottomTeam = game.bottomTeamId ? tournament.teams[game.bottomTeamId] : null;
        const total = data.topPickers.length + data.bottomPickers.length;

        return (
          <View key={game.id} style={styles.gameCard}>
            <TeamPickRow
              team={topTeam ? `(${topTeam.seed}) ${topTeam.name}` : "TBD"}
              count={data.topPickers.length}
              total={total}
              pickers={data.topPickers}
              isWinner={game.winnerId === game.topTeamId}
              position="top"
            />
            <View style={styles.divider} />
            <TeamPickRow
              team={bottomTeam ? `(${bottomTeam.seed}) ${bottomTeam.name}` : "TBD"}
              count={data.bottomPickers.length}
              total={total}
              pickers={data.bottomPickers}
              isWinner={game.winnerId === game.bottomTeamId}
              position="bottom"
            />
          </View>
        );
      })}
    </ScrollView>
  );
}

function TeamPickRow({
  team,
  count,
  total,
  pickers,
  isWinner,
  position,
}: {
  team: string;
  count: number;
  total: number;
  pickers: string[];
  isWinner: boolean;
  position: "top" | "bottom";
}) {
  const barWidth = total > 0 ? (count / total) * 100 : 0;
  const barColor = position === "top" ? colors.accent : colors.primary;

  return (
    <View style={styles.teamPickRow}>
      <View style={styles.teamPickHeader}>
        <Text style={[styles.teamPickName, isWinner && styles.teamPickNameWinner]} numberOfLines={1}>
          {team}
        </Text>
        <Text style={styles.teamPickCount}>{count}</Text>
      </View>
      {total > 0 && (
        <View style={styles.barBg}>
          <View style={[styles.barFill, { width: `${barWidth}%`, backgroundColor: barColor }]} />
        </View>
      )}
      {pickers.length > 0 && (
        <Text style={styles.pickerNames} numberOfLines={2}>
          {pickers.join(", ")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.md,
  },
  roundBar: {
    flexDirection: "row",
    gap: spacing.xs,
    marginBottom: spacing.md,
    paddingBottom: spacing.xs,
  },
  roundTab: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surface,
  },
  roundTabActive: {
    backgroundColor: colors.surfaceLight,
  },
  roundTabText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: "600",
  },
  roundTabTextActive: {
    color: colors.text,
  },
  gameCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
    overflow: "hidden",
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
  teamPickRow: {
    padding: spacing.sm,
  },
  teamPickHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  teamPickName: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: "500",
    flex: 1,
  },
  teamPickNameWinner: {
    fontWeight: "700",
  },
  teamPickCount: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: "700",
    marginLeft: spacing.sm,
  },
  barBg: {
    height: 6,
    backgroundColor: colors.border,
    borderRadius: 3,
    overflow: "hidden",
    marginBottom: 4,
  },
  barFill: {
    height: 6,
    borderRadius: 3,
  },
  pickerNames: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontStyle: "italic",
    marginTop: spacing.lg,
  },
});
