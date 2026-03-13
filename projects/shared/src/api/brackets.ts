import type { UserBracket, BracketPick } from '../models/bracket';

export interface CreateBracketRequest {
  name?: string;
}

export interface UpdateBracketRequest {
  name?: string;
  picks?: Record<string, BracketPick>;
}

export interface SubmitBracketRequest {
  picks: Record<string, BracketPick>;
  bracketId?: string;
  name?: string;
}

export interface SubmitBracketResponse {
  bracket: UserBracket;
}

export interface GetUserBracketsResponse {
  brackets: UserBracket[];
}

export interface GetBracketResponse {
  bracket: UserBracket;
}

export interface GetAllBracketsResponse {
  brackets: UserBracket[];
}

export interface SubmitSurePicksRequest {
  sureLosers: string[];
}

export interface SubmitRepicksRequest {
  repicks: Record<string, BracketPick>;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  bracketId: string;
  bracketName: string;
  totalScore: number;
  bracketScore: number;
  surePickScore: number;
  propScore: number;
  pickCount: number;
  totalGames: number;
  championTeamName: string | null;
  potentialScore: number;
  sureLoserCount: number;
  sureLoserRequired: number;
}

export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
}
