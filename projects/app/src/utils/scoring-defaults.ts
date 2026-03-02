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

export const SEEDS = Array.from({ length: 16 }, (_, i) => i + 1);

export type ScoringPreset = "basic" | "dynamic";

const BASIC_ROUND_POINTS: Record<Round, number> = {
  R64: 1,
  R32: 2,
  S16: 4,
  E8: 8,
  F4: 16,
  CHAMPIONSHIP: 32,
};

const DYNAMIC_BASE: Record<Round, number> = {
  R64: 1,
  R32: 2,
  S16: 4,
  E8: 8,
  F4: 16,
  CHAMPIONSHIP: 32,
};

const DYNAMIC_INCREMENT: Record<Round, number> = {
  R64: 0.25,
  R32: 0.5,
  S16: 1,
  E8: 2,
  F4: 4,
  CHAMPIONSHIP: 8,
};

export function buildScoringMatrix(preset: ScoringPreset): ScoringMatrix {
  const matrix: ScoringMatrix = {};
  for (const seed of SEEDS) {
    matrix[seed] = {} as Record<Round, number>;
    for (const round of ROUNDS) {
      if (preset === "basic") {
        matrix[seed][round] = BASIC_ROUND_POINTS[round];
      } else {
        matrix[seed][round] =
          DYNAMIC_BASE[round] + (seed - 1) * DYNAMIC_INCREMENT[round];
      }
    }
  }
  return matrix;
}

export const DEFAULT_SURE_PICK_CONFIG: SurePickConfig = {
  sureWinnersEnabled: false,
  sureLosersEnabled: false,
  sureWinnerCount: 16,
  sureLoserCount: 16,
  sureWinnerBonus: 1,
  sureWinnerPenalty: -1,
  sureLoserPenalty: -1,
  sureLoserBonus: 1,
};

export const DEFAULT_REPICK_CONFIG: RepickConfig = {
  enabled: false,
  repickCount: 3,
};
