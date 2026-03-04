import React from "react";
import { View, Text, StyleSheet } from "react-native";
import type { WhatIfProbabilityResponse } from "@madness/shared";
import { colors, fontSize, spacing, borderRadius } from "../theme";
import { SectionCard } from "./SectionCard";

interface Props {
  data: WhatIfProbabilityResponse;
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function ProbabilityResults({ data }: Props) {
  const sorted = [...data.probabilities].sort((a, b) => b.probFirst - a.probFirst);

  return (
    <SectionCard title="Win Probabilities">
      <View style={styles.header}>
        <Text style={styles.methodText}>
          {data.method === "brute_force" ? "Exact" : "Monte Carlo"} — {data.totalScenarios.toLocaleString()} scenarios
          {data.samplesUsed ? ` (${data.samplesUsed.toLocaleString()} samples)` : ""}
        </Text>
        <Text style={styles.methodText}>
          {data.remainingGames} game{data.remainingGames !== 1 ? "s" : ""} remaining
        </Text>
      </View>

      <View style={styles.tableHeader}>
        <Text style={[styles.colName, styles.colHeaderText]}>Bracket</Text>
        <Text style={[styles.colPct, styles.colHeaderText]}>1st</Text>
        <Text style={[styles.colPct, styles.colHeaderText]}>2nd</Text>
        <Text style={[styles.colPct, styles.colHeaderText]}>3rd</Text>
      </View>

      {sorted.map((row) => (
        <View key={row.bracketId} style={styles.tableRow}>
          <View style={styles.colName}>
            <Text style={styles.rowName} numberOfLines={1}>{row.displayName}</Text>
            <Text style={styles.rowBracket} numberOfLines={1}>{row.bracketName}</Text>
          </View>
          <Text style={[styles.colPct, styles.rowPct, row.probFirst > 0 && styles.pctHighlight]}>
            {pct(row.probFirst)}
          </Text>
          <Text style={[styles.colPct, styles.rowPct]}>
            {pct(row.probSecond)}
          </Text>
          <Text style={[styles.colPct, styles.rowPct]}>
            {pct(row.probThird)}
          </Text>
        </View>
      ))}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  header: {
    marginBottom: spacing.md,
  },
  methodText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  tableHeader: {
    flexDirection: "row",
    paddingBottom: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: spacing.xs,
  },
  colHeaderText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
  colName: {
    flex: 1,
  },
  colPct: {
    width: 52,
    textAlign: "right",
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowName: {
    color: colors.text,
    fontSize: fontSize.sm,
  },
  rowBracket: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  rowPct: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
  },
  pctHighlight: {
    color: colors.accent,
    fontWeight: "700",
  },
});
