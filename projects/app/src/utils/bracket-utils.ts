import type { Game, Team, Round } from "@madness/shared";
import type { BracketPick } from "@madness/shared";

export const ROUND_ORDER: Round[] = [
  "R64",
  "R32",
  "S16",
  "E8",
  "F4",
  "CHAMPIONSHIP",
];

const PREV_ROUND: Partial<Record<Round, Round>> = {
  R32: "R64",
  S16: "R32",
  E8: "S16",
  F4: "E8",
  CHAMPIONSHIP: "F4",
};

/**
 * Group games by round, sorted by gameIndex within each round.
 */
export function gamesByRound(
  games: Record<string, Game>
): Record<Round, Game[]> {
  const result: Record<string, Game[]> = {};
  for (const round of ROUND_ORDER) {
    result[round] = [];
  }
  for (const game of Object.values(games)) {
    if (result[game.round]) {
      result[game.round].push(game);
    }
  }
  for (const round of ROUND_ORDER) {
    result[round].sort((a, b) => a.gameIndex - b.gameIndex);
  }
  return result as Record<Round, Game[]>;
}

/**
 * Build a map from each game to its two "feeder" games in the previous round.
 * Feeder games are matched by: a game at gameIndex L in round R
 * gets fed by games at gameIndex (2L-1) and (2L) in the previous round.
 */
export function buildFeederMap(
  games: Record<string, Game>
): Record<string, { topFeederGameId: string | null; bottomFeederGameId: string | null }> {
  const byRound = gamesByRound(games);
  const feederMap: Record<
    string,
    { topFeederGameId: string | null; bottomFeederGameId: string | null }
  > = {};

  // Build lookup: round + gameIndex -> gameId
  const indexLookup: Record<string, string> = {};
  for (const game of Object.values(games)) {
    indexLookup[`${game.round}_${game.gameIndex}`] = game.id;
  }

  for (const round of ROUND_ORDER) {
    const prev = PREV_ROUND[round];
    for (const game of byRound[round]) {
      if (!prev) {
        // R64 has no feeders
        feederMap[game.id] = {
          topFeederGameId: null,
          bottomFeederGameId: null,
        };
      } else {
        const topIdx = game.gameIndex * 2 - 1;
        const bottomIdx = game.gameIndex * 2;
        feederMap[game.id] = {
          topFeederGameId: indexLookup[`${prev}_${topIdx}`] ?? null,
          bottomFeederGameId: indexLookup[`${prev}_${bottomIdx}`] ?? null,
        };
      }
    }
  }

  return feederMap;
}

/**
 * Given the user's picks and the feeder map, determine the two teams
 * competing in each game. For R64, teams come from the tournament data.
 * For later rounds, teams come from the user's picks in the feeder games.
 */
export function resolveMatchups(
  games: Record<string, Game>,
  teams: Record<string, Team>,
  picks: Record<string, BracketPick>,
  feederMap: Record<
    string,
    { topFeederGameId: string | null; bottomFeederGameId: string | null }
  >
): Record<string, { topTeam: Team | null; bottomTeam: Team | null }> {
  const matchups: Record<
    string,
    { topTeam: Team | null; bottomTeam: Team | null }
  > = {};

  const byRound = gamesByRound(games);

  for (const round of ROUND_ORDER) {
    for (const game of byRound[round]) {
      if (round === "R64") {
        matchups[game.id] = {
          topTeam: game.topTeamId ? teams[game.topTeamId] ?? null : null,
          bottomTeam: game.bottomTeamId
            ? teams[game.bottomTeamId] ?? null
            : null,
        };
      } else {
        const feeders = feederMap[game.id];
        const topPickedTeamId = feeders?.topFeederGameId
          ? picks[feeders.topFeederGameId]?.pickedTeamId ?? null
          : null;
        const bottomPickedTeamId = feeders?.bottomFeederGameId
          ? picks[feeders.bottomFeederGameId]?.pickedTeamId ?? null
          : null;

        matchups[game.id] = {
          topTeam: topPickedTeamId ? teams[topPickedTeamId] ?? null : null,
          bottomTeam: bottomPickedTeamId
            ? teams[bottomPickedTeamId] ?? null
            : null,
        };
      }
    }
  }

  return matchups;
}

/**
 * Resolve matchups from actual game data (for locked mode).
 * Reads topTeamId/bottomTeamId directly from each game rather than
 * deriving from user picks via feeder games.
 */
export function resolveActualMatchups(
  games: Record<string, Game>,
  teams: Record<string, Team>
): Record<string, { topTeam: Team | null; bottomTeam: Team | null }> {
  const matchups: Record<
    string,
    { topTeam: Team | null; bottomTeam: Team | null }
  > = {};

  for (const game of Object.values(games)) {
    matchups[game.id] = {
      topTeam: game.topTeamId ? teams[game.topTeamId] ?? null : null,
      bottomTeam: game.bottomTeamId
        ? teams[game.bottomTeamId] ?? null
        : null,
    };
  }

  return matchups;
}

/**
 * Find the current round — the earliest round that still has undecided games.
 * Falls back to "R64" if all games are decided or tournament hasn't started.
 */
export function getCurrentRound(games: Record<string, Game>): Round {
  const byRound = gamesByRound(games);
  for (const round of ROUND_ORDER) {
    const roundGames = byRound[round];
    if (roundGames.length > 0 && roundGames.some(g => !g.winnerId)) {
      return round;
    }
  }
  return "CHAMPIONSHIP";
}

/**
 * Count how many picks are complete for a given round.
 */
export function roundProgress(
  round: Round,
  games: Record<string, Game>,
  picks: Record<string, BracketPick>
): { picked: number; total: number } {
  const roundGames = Object.values(games).filter((g) => g.round === round);
  const picked = roundGames.filter((g) => picks[g.id]).length;
  return { picked, total: roundGames.length };
}
