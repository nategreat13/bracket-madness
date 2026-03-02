import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { colors, fontSize, spacing, borderRadius } from "../theme";
import type { Team } from "@madness/shared";

interface GameCardProps {
  topTeam: Team | null;
  bottomTeam: Team | null;
  pickedTeamId: string | null;
  onPick: (teamId: string) => void;
}

function TeamRow({
  team,
  isPicked,
  onPress,
  position,
}: {
  team: Team | null;
  isPicked: boolean;
  onPress: () => void;
  position: "top" | "bottom";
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

  return (
    <TouchableOpacity
      style={[
        styles.teamRow,
        position === "top" ? styles.teamTop : styles.teamBottom,
        isPicked && styles.teamPicked,
      ]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={styles.seedBadge}>
        <Text style={styles.seedText}>{team.seed}</Text>
      </View>
      <Text style={[styles.teamName, isPicked && styles.teamNamePicked]} numberOfLines={1}>
        {team.name}
      </Text>
    </TouchableOpacity>
  );
}

export function GameCard({
  topTeam,
  bottomTeam,
  pickedTeamId,
  onPick,
}: GameCardProps) {
  return (
    <View style={styles.card}>
      <TeamRow
        team={topTeam}
        isPicked={!!topTeam && pickedTeamId === topTeam.id}
        onPress={() => topTeam && onPick(topTeam.id)}
        position="top"
      />
      <View style={styles.divider} />
      <TeamRow
        team={bottomTeam}
        isPicked={!!bottomTeam && pickedTeamId === bottomTeam.id}
        onPress={() => bottomTeam && onPick(bottomTeam.id)}
        position="bottom"
      />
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
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
});
