import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Alert,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiGet, apiPut } from "../../../../src/services/api";
import { Button } from "../../../../src/components/Button";
import { SectionCard } from "../../../../src/components/SectionCard";
import { ToggleRow } from "../../../../src/components/ToggleRow";
import { NumberStepper } from "../../../../src/components/NumberStepper";
import { colors, fontSize, spacing, borderRadius } from "../../../../src/theme";
import {
  ROUNDS,
  ROUND_LABELS,
  SEEDS,
  buildDefaultScoringMatrix,
  DEFAULT_SURE_PICK_CONFIG,
  DEFAULT_REPICK_CONFIG,
} from "../../../../src/utils/scoring-defaults";
import type {
  Group,
  GetGroupResponse,
  ScoringMatrix,
  SurePickConfig,
  RepickConfig,
  Round,
} from "@madness/shared";

export default function GroupSettings() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [scoringMatrix, setScoringMatrix] = useState<ScoringMatrix>(
    buildDefaultScoringMatrix
  );
  const [surePickConfig, setSurePickConfig] = useState<SurePickConfig>(
    DEFAULT_SURE_PICK_CONFIG
  );
  const [repickConfig, setRepickConfig] = useState<RepickConfig>(
    DEFAULT_REPICK_CONFIG
  );

  useEffect(() => {
    if (!id) return;
    apiGet<GetGroupResponse>(`/groups/${id}`).then(({ group }) => {
      const hasMatrix =
        group.scoringMatrix && Object.keys(group.scoringMatrix).length > 0;
      setScoringMatrix(hasMatrix ? group.scoringMatrix : buildDefaultScoringMatrix());
      setSurePickConfig(
        group.surePickConfig.sureWinnerCount > 0
          ? group.surePickConfig
          : DEFAULT_SURE_PICK_CONFIG
      );
      setRepickConfig(
        group.repickConfig.repickCount > 0
          ? group.repickConfig
          : DEFAULT_REPICK_CONFIG
      );
      setLoading(false);
    });
  }, [id]);

  const updateCell = (seed: number, round: Round, text: string) => {
    const num = parseInt(text, 10);
    if (text === "" || isNaN(num)) return;
    setScoringMatrix((prev) => ({
      ...prev,
      [seed]: { ...prev[seed], [round]: num },
    }));
  };

  const handleResetMatrix = () => {
    setScoringMatrix(buildDefaultScoringMatrix());
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiPut(`/groups/${id}`, {
        scoringMatrix,
        surePickConfig,
        repickConfig,
      });
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <Text style={styles.loadingText}>Loading settings...</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Scoring Matrix */}
      <SectionCard title="Scoring Matrix">
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View>
            {/* Header row */}
            <View style={styles.gridRow}>
              <View style={styles.seedHeader}>
                <Text style={styles.headerText}>Seed</Text>
              </View>
              {ROUNDS.map((round) => (
                <View key={round} style={styles.colHeader}>
                  <Text style={styles.headerText}>
                    {ROUND_LABELS[round]}
                  </Text>
                </View>
              ))}
            </View>

            {/* Data rows */}
            {SEEDS.map((seed) => (
              <View key={seed} style={styles.gridRow}>
                <View style={styles.seedCell}>
                  <Text style={styles.seedText}>{seed}</Text>
                </View>
                {ROUNDS.map((round) => (
                  <View key={round} style={styles.cell}>
                    <TextInput
                      style={styles.cellInput}
                      value={String(scoringMatrix[seed]?.[round] ?? 0)}
                      onChangeText={(text) => updateCell(seed, round, text)}
                      keyboardType="number-pad"
                      selectTextOnFocus
                    />
                  </View>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>

        <Button
          title="Reset to Defaults"
          onPress={handleResetMatrix}
          variant="outline"
          style={{ marginTop: spacing.md }}
        />
      </SectionCard>

      {/* Sure Picks */}
      <SectionCard title="Sure Picks">
        <ToggleRow
          label="Enable Sure Picks"
          value={surePickConfig.enabled}
          onValueChange={(enabled) =>
            setSurePickConfig((prev) => ({ ...prev, enabled }))
          }
        />
        {surePickConfig.enabled && (
          <View>
            <NumberStepper
              label="Sure Winners"
              value={surePickConfig.sureWinnerCount}
              onValueChange={(sureWinnerCount) =>
                setSurePickConfig((prev) => ({ ...prev, sureWinnerCount }))
              }
              min={0}
              max={16}
            />
            <NumberStepper
              label="Sure Losers"
              value={surePickConfig.sureLoserCount}
              onValueChange={(sureLoserCount) =>
                setSurePickConfig((prev) => ({ ...prev, sureLoserCount }))
              }
              min={0}
              max={16}
            />
            <NumberStepper
              label="Winner Bonus"
              value={surePickConfig.sureWinnerBonus}
              onValueChange={(sureWinnerBonus) =>
                setSurePickConfig((prev) => ({ ...prev, sureWinnerBonus }))
              }
              min={0}
              max={50}
            />
            <NumberStepper
              label="Winner Penalty"
              value={Math.abs(surePickConfig.sureWinnerPenalty)}
              onValueChange={(val) =>
                setSurePickConfig((prev) => ({
                  ...prev,
                  sureWinnerPenalty: -val,
                }))
              }
              min={0}
              max={50}
            />
            <NumberStepper
              label="Loser Bonus"
              value={surePickConfig.sureLoserBonus}
              onValueChange={(sureLoserBonus) =>
                setSurePickConfig((prev) => ({ ...prev, sureLoserBonus }))
              }
              min={0}
              max={50}
            />
            <NumberStepper
              label="Loser Penalty"
              value={Math.abs(surePickConfig.sureLoserPenalty)}
              onValueChange={(val) =>
                setSurePickConfig((prev) => ({
                  ...prev,
                  sureLoserPenalty: -val,
                }))
              }
              min={0}
              max={50}
            />
          </View>
        )}
      </SectionCard>

      {/* Repicks */}
      <SectionCard title="Repicks">
        <ToggleRow
          label="Enable Repicks"
          value={repickConfig.enabled}
          onValueChange={(enabled) =>
            setRepickConfig((prev) => ({ ...prev, enabled }))
          }
        />
        {repickConfig.enabled && (
          <NumberStepper
            label="Repick Count"
            value={repickConfig.repickCount}
            onValueChange={(repickCount) =>
              setRepickConfig((prev) => ({ ...prev, repickCount }))
            }
            min={1}
            max={16}
          />
        )}
      </SectionCard>

      <Button title="Save Settings" onPress={handleSave} loading={saving} />

      <View style={{ height: spacing.xxl }} />
    </ScrollView>
  );
}

const CELL_W = 56;
const SEED_W = 48;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    padding: spacing.md,
  },
  loadingText: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    textAlign: "center",
    marginTop: spacing.xxl,
  },
  gridRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  seedHeader: {
    width: SEED_W,
    paddingVertical: spacing.xs,
    alignItems: "center",
  },
  colHeader: {
    width: CELL_W,
    paddingVertical: spacing.xs,
    alignItems: "center",
  },
  headerText: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
  seedCell: {
    width: SEED_W,
    paddingVertical: spacing.xs,
    alignItems: "center",
  },
  seedText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: "600",
  },
  cell: {
    width: CELL_W,
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  cellInput: {
    backgroundColor: colors.surfaceLight,
    borderRadius: borderRadius.sm,
    color: colors.text,
    fontSize: fontSize.sm,
    textAlign: "center",
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
});
