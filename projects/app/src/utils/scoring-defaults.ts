import type { Round } from "@madness/shared";
import type { ScoringMatrix, SurePickConfig, RepickConfig } from "@madness/shared";

export const ROUNDS: Round[] = ["R64", "R32", "S16", "E8", "F4", "CHAMPIONSHIP"];

export const ROUND_LABELS: Record<Round, string> = {
  R64: "R64",
  R32: "R32",
  S16: "S16",
  E8: "E8",
  F4: "F4",
  CHAMPIONSHIP: "Champ",
};

export const ROUND_MULTIPLIERS: Record<Round, number> = {
  R64: 1,
  R32: 2,
  S16: 4,
  E8: 8,
  F4: 16,
  CHAMPIONSHIP: 32,
};

export const SEEDS = Array.from({ length: 16 }, (_, i) => i + 1);

export function buildDefaultScoringMatrix(): ScoringMatrix {
  const matrix: ScoringMatrix = {};
  for (const seed of SEEDS) {
    matrix[seed] = {} as Record<Round, number>;
    for (const round of ROUNDS) {
      matrix[seed][round] = seed * ROUND_MULTIPLIERS[round];
    }
  }
  return matrix;
}

export const DEFAULT_SURE_PICK_CONFIG: SurePickConfig = {
  enabled: false,
  sureWinnerCount: 2,
  sureLoserCount: 2,
  sureWinnerBonus: 5,
  sureWinnerPenalty: -5,
  sureLoserPenalty: -5,
  sureLoserBonus: 5,
};

export const DEFAULT_REPICK_CONFIG: RepickConfig = {
  enabled: false,
  repickCount: 3,
};
