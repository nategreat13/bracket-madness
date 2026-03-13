import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import * as Haptics from "expo-haptics";
import { colors, fontSize, spacing, borderRadius } from "../theme";
import type { Team, GameStatus } from "@madness/shared";

interface GameCardProps {
  topTeam: Team | null;
  bottomTeam: Team | null;
  pickedTeamId: string | null;
  onPick: (teamId: string) => void;
  mode?: "edit" | "locked";
  pickResult?: "correct" | "incorrect" | null;
  pointsEarned?: number | null;
  topScore?: number | null;
  bottomScore?: number | null;
  gameStatus?: GameStatus;
  statusDetail?: string;
  topEliminated?: boolean;
  bottomEliminated?: boolean;
  predictedTopTeam?: Team;
  predictedBottomTeam?: Team;
  topSureLoser?: boolean;
  bottomSureLoser?: boolean;
  topDisabled?: boolean;
  bottomDisabled?: boolean;
  repicked?: boolean;
}

function LiveDot() {
  return <View style={styles.liveDot} />;
}

function TeamRow({
  team,
  isPicked,
  onPress,
  position,
  mode,
  score,
  isWinner,
  isEliminated,
  sureLoser,
  disabled,
}: {
  team: Team | null;
  isPicked: boolean;
  onPress: () => void;
  position: "top" | "bottom";
  mode: "edit" | "locked";
  score?: number | null;
  isWinner?: boolean;
  isEliminated?: boolean;
  sureLoser?: boolean;
  disabled?: boolean;
}) {
  if (!team) {
    return (
      <View
        style={[
          styles.teamRow,
          position === "top" ? styles.teamTop : styles.teamBottom,
          styles.teamEmpty,
        ]}
      >
        <Text style={styles.emptyText}>TBD</Text>
      </View>
    );
  }

  const content = (
    <>
      <View style={styles.seedBadge}>
        <Text style={styles.seedText}>{team.seed}</Text>
      </View>
      <Text
        style={[
          styles.teamName,
          isPicked && !disabled && styles.teamNamePicked,
          mode === "locked" && isWinner && styles.teamNameWinner,
          (disabled || (mode === "locked" && isEliminated && !isPicked)) && styles.teamNameEliminated,
        ]}
        numberOfLines={1}
      >
        {team.name}
      </Text>
      {sureLoser && (
        <View style={styles.surePickBadge}>
          <Text style={styles.surePickBadgeText}>SL</Text>
        </View>
      )}
      {mode === "locked" && score != null && (
        <Text
          style={[
            styles.scoreText,
            isWinner && styles.scoreTextWinner,
          ]}
        >
          {score}
        </Text>
      )}
    </>
  );

  if (mode === "locked" || disabled) {
    return (
      <View
        style={[
          styles.teamRow,
          position === "top" ? styles.teamTop : styles.teamBottom,
          isPicked && !disabled && styles.teamPicked,
        ]}
      >
        {content}
      </View>
    );
  }

  return (
    <TouchableOpacity
      style={[
        styles.teamRow,
        position === "top" ? styles.teamTop : styles.teamBottom,
        isPicked && styles.teamPicked,
      ]}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      activeOpacity={0.7}
    >
      {content}
    </TouchableOpacity>
  );
}

export function GameCard({
  topTeam,
  bottomTeam,
  pickedTeamId,
  onPick,
  mode = "edit",
  pickResult,
  pointsEarned,
  topScore,
  bottomScore,
  gameStatus,
  statusDetail,
  topEliminated = false,
  bottomEliminated = false,
  predictedTopTeam,
  predictedBottomTeam,
  topSureLoser,
  bottomSureLoser,
  topDisabled = false,
  bottomDisabled = false,
  repicked = false,
}: GameCardProps) {
  const isLive = gameStatus === "in";
  const isFinal = gameStatus === "post";

  const winnerId =
    isFinal && topScore != null && bottomScore != null
      ? topScore > bottomScore
        ? topTeam?.id
        : bottomTeam?.id
      : null;

  return (
    <View
      style={[
        styles.card,
        mode === "locked" &&
          pickResult === "correct" &&
          styles.cardCorrect,
        mode === "locked" &&
          pickResult === "incorrect" &&
          styles.cardIncorrect,
        repicked && styles.cardRepicked,
      ]}
    >
      <TeamRow
        team={topTeam}
        isPicked={!!topTeam && pickedTeamId === topTeam.id}
        onPress={() => topTeam && onPick(topTeam.id)}
        position="top"
        mode={mode}
        score={topScore}
        isWinner={winnerId === topTeam?.id}
        isEliminated={topEliminated}
        sureLoser={topSureLoser}
        disabled={topDisabled}
      />
      {predictedTopTeam && (
        <View style={styles.predictionRow}>
          <Text style={styles.predictionText}>
            Picked: #{predictedTopTeam.seed} {predictedTopTeam.name}
          </Text>
        </View>
      )}
      <View style={styles.divider} />
      <TeamRow
        team={bottomTeam}
        isPicked={!!bottomTeam && pickedTeamId === bottomTeam.id}
        onPress={() => bottomTeam && onPick(bottomTeam.id)}
        position="bottom"
        mode={mode}
        score={bottomScore}
        isWinner={winnerId === bottomTeam?.id}
        isEliminated={bottomEliminated}
        sureLoser={bottomSureLoser}
        disabled={bottomDisabled}
      />
      {predictedBottomTeam && (
        <View style={styles.predictionRow}>
          <Text style={styles.predictionText}>
            Picked: #{predictedBottomTeam.seed} {predictedBottomTeam.name}
          </Text>
        </View>
      )}
      {mode === "locked" && (isLive || isFinal) && (
        <View style={styles.statusBadge}>
          {isLive && <LiveDot />}
          <Text style={[styles.statusText, isLive && styles.statusTextLive]}>
            {isLive ? statusDetail || "Live" : "Final"}
          </Text>
          {isFinal && pointsEarned != null && (
            <Text
              style={[
                styles.pointsText,
                pointsEarned > 0 && styles.pointsPositive,
                pointsEarned < 0 && styles.pointsNegative,
              ]}
            >
              {pointsEarned > 0 ? `+${pointsEarned}` : pointsEarned === 0 ? "+0" : `${pointsEarned}`}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  cardCorrect: {
    borderLeftWidth: 3,
    borderLeftColor: colors.success,
  },
  cardIncorrect: {
    borderLeftWidth: 3,
    borderLeftColor: colors.error,
  },
  cardRepicked: {
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
  },
  teamRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
  },
  teamTop: {
    borderTopLeftRadius: borderRadius.md,
    borderTopRightRadius: borderRadius.md,
  },
  teamBottom: {
    borderBottomLeftRadius: borderRadius.md,
    borderBottomRightRadius: borderRadius.md,
  },
  teamEmpty: {
    justifyContent: "center",
    minHeight: 40,
  },
  teamPicked: {
    backgroundColor: colors.surfaceLight,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontStyle: "italic",
    paddingLeft: spacing.sm,
  },
  seedBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.sm,
  },
  seedText: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: "700",
  },
  teamName: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: "500",
    flex: 1,
  },
  teamNamePicked: {
    color: colors.accent,
    fontWeight: "700",
  },
  teamNameWinner: {
    fontWeight: "700",
  },
  teamNameEliminated: {
    color: colors.textMuted,
    textDecorationLine: "line-through",
  },
  scoreText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: "500",
    marginLeft: spacing.sm,
  },
  scoreTextWinner: {
    color: colors.text,
    fontWeight: "700",
  },
  surePickBadge: {
    width: 24,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: spacing.sm,
    backgroundColor: colors.error,
  },
  surePickBadgeText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: "700",
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
    backgroundColor: colors.bg,
  },
  statusText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
  statusTextLive: {
    color: colors.error,
  },
  pointsText: {
    fontSize: fontSize.xs,
    fontWeight: "700",
    marginLeft: spacing.sm,
    color: colors.textMuted,
  },
  pointsPositive: {
    color: colors.success,
  },
  pointsNegative: {
    color: colors.error,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.error,
    marginRight: 4,
  },
  predictionRow: {
    paddingHorizontal: spacing.sm,
    paddingBottom: 4,
    paddingLeft: 40,
  },
  predictionText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontStyle: "italic",
  },
});
