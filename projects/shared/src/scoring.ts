import type { ScoringMatrix, SurePickConfig } from './models/scoring';
import type { UserBracket, BracketPick } from './models/bracket';
import type { Game, Team } from './models/tournament';

export interface ScoreBreakdown {
  bracketScore: number;
  surePickScore: number;
  propScore: number;
  totalScore: number;
}

export function effectivePicks(bracket: UserBracket): Record<string, BracketPick> {
  return { ...bracket.picks, ...bracket.repicks };
}

export function calculateBracketScore(
  picks: UserBracket['picks'],
  games: Record<string, Game>,
  teams: Record<string, Team>,
  matrix: ScoringMatrix
): number {
  let score = 0;

  for (const [gameId, pick] of Object.entries(picks)) {
    const game = games[gameId];
    if (!game || !game.winnerId) continue;

    if (pick.pickedTeamId === game.winnerId) {
      const team = teams[pick.pickedTeamId];
      if (team && matrix[team.seed]?.[game.round]) {
        score += matrix[team.seed][game.round];
      }
    }
  }

  return score;
}

export function calculateWhatIfBracketScore(
  picks: UserBracket['picks'],
  games: Record<string, Game>,
  teams: Record<string, Team>,
  matrix: ScoringMatrix,
  whatIfWinners: Record<string, string>
): number {
  let score = 0;

  for (const [gameId, pick] of Object.entries(picks)) {
    const game = games[gameId];
    if (!game) continue;

    const winner = game.winnerId ?? whatIfWinners[gameId];
    if (!winner) continue;

    if (pick.pickedTeamId === winner) {
      const team = teams[pick.pickedTeamId];
      if (team && matrix[team.seed]?.[game.round]) {
        score += matrix[team.seed][game.round];
      }
    }
  }

  return score;
}

export function calculateSurePickScore(
  sureWinners: string[],
  sureLosers: string[],
  games: Record<string, Game>,
  config: SurePickConfig
): number {
  let score = 0;

  const r64Games = Object.values(games).filter(g => g.round === 'R64');

  if (config.sureWinnersEnabled) {
    for (const teamId of sureWinners) {
      const game = r64Games.find(g => g.topTeamId === teamId || g.bottomTeamId === teamId);
      if (!game || !game.winnerId) continue;

      if (game.winnerId === teamId) {
        score += config.sureWinnerBonus;
      } else {
        score -= config.sureWinnerPenalty;
      }
    }
  }

  if (config.sureLosersEnabled) {
    for (const teamId of sureLosers) {
      const game = r64Games.find(g => g.topTeamId === teamId || g.bottomTeamId === teamId);
      if (!game || !game.winnerId) continue;

      if (game.winnerId === teamId) {
        score -= config.sureLoserPenalty;
      } else {
        score += config.sureLoserBonus;
      }
    }
  }

  return score;
}

export function calculateTotalScore(
  bracketScore: number,
  surePickScore: number,
  propScore: number
): ScoreBreakdown {
  return {
    bracketScore,
    surePickScore,
    propScore,
    totalScore: bracketScore + surePickScore + propScore,
  };
}
