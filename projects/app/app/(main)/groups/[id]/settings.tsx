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
  buildScoringMatrix,
  DEFAULT_SURE_PICK_CONFIG,
  DEFAULT_REPICK_CONFIG,
} from "../../../../src/utils/scoring-defaults";
import type { ScoringPreset } from "../../../../src/utils/scoring-defaults";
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

  const [scoringMatrix, setScoringMatrix] = useState<ScoringMatrix>(() =>
    buildScoringMatrix("basic")
  );
  const [surePickConfig, setSurePickConfig] = useState<SurePickConfig>(
    DEFAULT_SURE_PICK_CONFIG
  );
  const [repickConfig, setRepickConfig] = useState<RepickConfig>(
    DEFAULT_REPICK_CONFIG
  );
  const [maxBracketsPerUser, setMaxBracketsPerUser] = useState(1);

  useEffect(() => {
    if (!id) return;
    apiGet<GetGroupResponse>(`/groups/${id}`).then(({ group }) => {
      const hasMatrix =
        group.scoringMatrix && Object.keys(group.scoringMatrix).length > 0;
      setScoringMatrix(hasMatrix ? group.scoringMatrix : buildScoringMatrix("basic"));
      setSurePickConfig(
        group.surePickConfig.sureWinnerCount > 0 || group.surePickConfig.sureLoserCount > 0
          ? group.surePickConfig
          : DEFAULT_SURE_PICK_CONFIG
      );
      setRepickConfig(
        group.repickConfig.repickCount > 0
          ? group.repickConfig
          : DEFAULT_REPICK_CONFIG
      );
      setMaxBracketsPerUser(group.maxBracketsPerUser || 1);
      setLoading(false);
    });
  }, [id]);

  const [editingCell, setEditingCell] = useState<{
    seed: number;
    round: Round;
    text: string;
  } | null>(null);

  const startEditing = (seed: number, round: Round) => {
    setEditingCell({
      seed,
      round,
      text: String(scoringMatrix[seed]?.[round] ?? 0),
    });
  };

  const commitEdit = () => {
    if (!editingCell) return;
    const num = parseFloat(editingCell.text);
    if (!isNaN(num)) {
      setScoringMatrix((prev) => ({
        ...prev,
        [editingCell.seed]: { ...prev[editingCell.seed], [editingCell.round]: num },
      }));
    }
    setEditingCell(null);
  };

  const handlePreset = (preset: ScoringPreset) => {
    setScoringMatrix(buildScoringMatrix(preset));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiPut(`/groups/${id}`, {
        scoringMatrix,
        surePickConfig,
        repickConfig,
        maxBracketsPerUser,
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
        {/* Header row */}
        <View style={styles.gridRow}>
          <View style={styles.seedCol}>
            <Text style={styles.headerText}>#</Text>
          </View>
          {ROUNDS.map((round) => (
            <View key={round} style={styles.roundCol}>
              <Text style={styles.headerText}>{ROUND_LABELS[round]}</Text>
            </View>
          ))}
        </View>

        {/* Data rows */}
        {SEEDS.map((seed) => (
          <View key={seed} style={styles.gridRow}>
            <View style={styles.seedCol}>
              <Text style={styles.seedText}>{seed}</Text>
            </View>
            {ROUNDS.map((round) => (
              <View key={round} style={styles.roundCol}>
                <TextInput
                  style={styles.cellInput}
                  value={
                    editingCell?.seed === seed && editingCell?.round === round
                      ? editingCell.text
                      : String(scoringMatrix[seed]?.[round] ?? 0)
                  }
                  onFocus={() => startEditing(seed, round)}
                  onChangeText={(text) =>
                    setEditingCell((prev) => prev ? { ...prev, text } : prev)
                  }
                  onBlur={commitEdit}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                />
              </View>
            ))}
          </View>
        ))}

        <View style={styles.presetRow}>
          <Button
            title="Basic Preset"
            onPress={() => handlePreset("basic")}
            variant="outline"
            style={{ flex: 1 }}
          />
          <Button
            title="Dynamic Preset"
            onPress={() => handlePreset("dynamic")}
            variant="outline"
            style={{ flex: 1 }}
          />
        </View>
      </SectionCard>

      {/* Sure Winners */}
      <SectionCard title="Sure Winners">
        <ToggleRow
          label="Enable Sure Winners"
          value={surePickConfig.sureWinnersEnabled}
          onValueChange={(sureWinnersEnabled) =>
            setSurePickConfig((prev) => ({ ...prev, sureWinnersEnabled }))
          }
        />
        {surePickConfig.sureWinnersEnabled && (
          <View>
            <NumberStepper
              label="Count"
              value={surePickConfig.sureWinnerCount}
              onValueChange={(sureWinnerCount) =>
                setSurePickConfig((prev) => ({ ...prev, sureWinnerCount }))
              }
              min={0}
              max={16}
            />
            <NumberStepper
              label="Bonus"
              value={surePickConfig.sureWinnerBonus}
              onValueChange={(sureWinnerBonus) =>
                setSurePickConfig((prev) => ({ ...prev, sureWinnerBonus }))
              }
              min={0}
              max={50}
            />
            <NumberStepper
              label="Penalty"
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
          </View>
        )}
      </SectionCard>

      {/* Sure Losers */}
      <SectionCard title="Sure Losers">
        <ToggleRow
          label="Enable Sure Losers"
          value={surePickConfig.sureLosersEnabled}
          onValueChange={(sureLosersEnabled) =>
            setSurePickConfig((prev) => ({ ...prev, sureLosersEnabled }))
          }
        />
        {surePickConfig.sureLosersEnabled && (
          <View>
            <NumberStepper
              label="Count"
              value={surePickConfig.sureLoserCount}
              onValueChange={(sureLoserCount) =>
                setSurePickConfig((prev) => ({ ...prev, sureLoserCount }))
              }
              min={0}
              max={16}
            />
            <NumberStepper
              label="Bonus"
              value={surePickConfig.sureLoserBonus}
              onValueChange={(sureLoserBonus) =>
                setSurePickConfig((prev) => ({ ...prev, sureLoserBonus }))
              }
              min={0}
              max={50}
            />
            <NumberStepper
              label="Penalty"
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

      {/* Max Brackets Per User */}
      <SectionCard title="Brackets">
        <NumberStepper
          label="Max Brackets Per User"
          value={maxBracketsPerUser}
          onValueChange={setMaxBracketsPerUser}
          min={1}
          max={10}
        />
      </SectionCard>

      <Button title="Save Settings" onPress={handleSave} loading={saving} />

      <View style={{ height: spacing.xxl }} />
    </ScrollView>
  );
}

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
  presetRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  gridRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  seedCol: {
    width: 28,
    alignItems: "center",
    paddingVertical: 2,
  },
  roundCol: {
    flex: 1,
    paddingHorizontal: 2,
    paddingVertical: 2,
    alignItems: "center",
  },
  headerText: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
  seedText: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
  cellInput: {
    backgroundColor: colors.surfaceLight,
    borderRadius: borderRadius.sm,
    color: colors.text,
    fontSize: fontSize.xs,
    textAlign: "center",
    paddingVertical: 4,
    width: "100%",
  },
});
