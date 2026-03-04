export interface BracketPick {
  gameId: string;
  pickedTeamId: string;
}

export interface UserBracket {
  id: string;
  name: string;
  userId: string;
  groupId: string | null;
  picks: Record<string, BracketPick>;
  sureWinners: string[];
  sureLosers: string[];
  repicksUsed: number;
  repicks: Record<string, BracketPick>;
  submittedAt: number;
  lockedAt: number | null;
}
