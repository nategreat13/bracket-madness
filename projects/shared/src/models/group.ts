import type { ScoringMatrix, SurePickConfig, RepickConfig } from './scoring';

export interface Group {
  id: string;
  name: string;
  leaderId: string;
  tournamentId: string;
  inviteCode: string;
  scoringMatrix: ScoringMatrix;
  surePickConfig: SurePickConfig;
  repickConfig: RepickConfig;
  maxBracketsPerUser: number;
  enabledProps: string[];
  propPointValues: Record<string, number>;
  createdAt: number;
}
