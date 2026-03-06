import type { Round } from './tournament';

export interface ScoringMatrix {
  [seed: number]: Record<Round, number>;
}

export interface SurePickConfig {
  sureLosersEnabled: boolean;
  sureLoserCount: number;
  sureLoserPenalty: number;
}

export interface RepickConfig {
  enabled: boolean;
  repickCount: number;
}
