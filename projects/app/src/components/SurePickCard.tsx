import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { colors, fontSize, spacing, borderRadius } from "../theme";
import type { Team } from "@madness/shared";

type SurePickState = "none" | "winner" | "loser";

interface SurePickCardProps {
  team: Team;
  state: SurePickState;
  onToggle: (teamId: string) => void;
}

export function SurePickCard({ team, state, onToggle }: SurePickCardProps) {
  return (
    <TouchableOpacity
      style={[
        styles.card,
        state === "winner" && styles.cardWinner,
        state === "loser" && styles.cardLoser,
      ]}
      onPress={() => onToggle(team.id)}
      activeOpacity={0.7}
    >
      <View style={styles.seedBadge}>
        <Text style={styles.seedText}>{team.seed}</Text>
      </View>
      <Text style={styles.teamName} numberOfLines={1}>
        {team.name}
      </Text>
      {state !== "none" && (
        <View
          style={[
            styles.badge,
            state === "winner" ? styles.badgeWinner : styles.badgeLoser,
          ]}
        >
          <Text style={styles.badgeText}>
            {state === "winner" ? "W" : "L"}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.xs,
  },
  cardWinner: {
    borderColor: colors.success,
    backgroundColor: "rgba(76, 175, 80, 0.1)",
  },
  cardLoser: {
    borderColor: colors.error,
    backgroundColor: "rgba(233, 69, 96, 0.1)",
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
  badge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: spacing.sm,
  },
  badgeWinner: {
    backgroundColor: colors.success,
  },
  badgeLoser: {
    backgroundColor: colors.error,
  },
  badgeText: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: "700",
  },
});
