export interface BracketProbability {
  userId: string;
  displayName: string;
  bracketId: string;
  bracketName: string;
  currentScore: number;
  maxPossibleScore: number;
  probFirst: number;
  probSecond: number;
  probThird: number;
  probTop3: number;
}

export interface WhatIfProbabilityResponse {
  probabilities: BracketProbability[];
  remainingGames: number;
  totalScenarios: number;
  method: 'brute_force' | 'monte_carlo';
  samplesUsed?: number;
}
