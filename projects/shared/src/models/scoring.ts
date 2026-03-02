import type { Round } from './tournament';

export interface ScoringMatrix {
  [seed: number]: Record<Round, number>;
}

export interface SurePickConfig {
  enabled: boolean;
  sureWinnerCount: number;
  sureLoserCount: number;
  sureWinnerBonus: number;
  sureWinnerPenalty: number;
  sureLoserPenalty: number;
  sureLoserBonus: number;
}

export interface RepickConfig {
  enabled: boolean;
  repickCount: number;
}
