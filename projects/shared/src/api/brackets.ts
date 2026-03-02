import type { UserBracket, BracketPick } from '../models/bracket';

export interface SubmitBracketRequest {
  picks: Record<string, BracketPick>;
}

export interface SubmitBracketResponse {
  bracket: UserBracket;
}

export interface GetBracketResponse {
  bracket: UserBracket;
}

export interface GetAllBracketsResponse {
  brackets: UserBracket[];
}

export interface SubmitSurePicksRequest {
  sureWinners: string[];
  sureLosers: string[];
}

export interface SubmitRepicksRequest {
  repicks: Record<string, BracketPick>;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  totalScore: number;
  bracketScore: number;
  surePickScore: number;
  propScore: number;
}

export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
}
