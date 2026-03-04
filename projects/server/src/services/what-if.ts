import type { Game, Team, Round, ScoringMatrix, UserBracket, BracketProbability } from "@madness/shared";
import { calculateWhatIfBracketScore, effectivePicks } from "./scoring";

const ROUND_ORDER: Round[] = ["R64", "R32", "S16", "E8", "F4", "CHAMPIONSHIP"];

const PREV_ROUND: Partial<Record<Round, Round>> = {
  R32: "R64",
  S16: "R32",
  E8: "S16",
  F4: "E8",
  CHAMPIONSHIP: "F4",
};

export function getRemainingGames(games: Record<string, Game>): Game[] {
  return Object.values(games).filter(g => g.winnerId === null);
}

function gamesByRound(games: Record<string, Game>): Record<Round, Game[]> {
  const result: Record<string, Game[]> = {};
  for (const round of ROUND_ORDER) result[round] = [];
  for (const game of Object.values(games)) {
    if (result[game.round]) result[game.round].push(game);
  }
  for (const round of ROUND_ORDER) {
    result[round].sort((a, b) => a.gameIndex - b.gameIndex);
  }
  return result as Record<Round, Game[]>;
}

export function buildFeederMap(
  games: Record<string, Game>
): Record<string, { topFeederGameId: string | null; bottomFeederGameId: string | null }> {
  const byRound = gamesByRound(games);
  const feederMap: Record<string, { topFeederGameId: string | null; bottomFeederGameId: string | null }> = {};
  const indexLookup: Record<string, string> = {};

  for (const game of Object.values(games)) {
    indexLookup[`${game.round}_${game.gameIndex}`] = game.id;
  }

  for (const round of ROUND_ORDER) {
    const prev = PREV_ROUND[round];
    for (const game of byRound[round]) {
      if (!prev) {
        feederMap[game.id] = { topFeederGameId: null, bottomFeederGameId: null };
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
 * Sort remaining games in round order so feeder games are resolved before their dependents.
 */
function sortByRoundOrder(remaining: Game[]): Game[] {
  const roundIndex = Object.fromEntries(ROUND_ORDER.map((r, i) => [r, i]));
  return [...remaining].sort((a, b) => {
    const rd = roundIndex[a.round] - roundIndex[b.round];
    return rd !== 0 ? rd : a.gameIndex - b.gameIndex;
  });
}

/**
 * Given a bit pattern, resolve each remaining game's winner.
 * Bit 0 = top team wins, bit 1 = bottom team wins.
 * Games are processed in round order so feeders resolve first.
 */
function resolveScenario(
  sortedRemaining: Game[],
  allGames: Record<string, Game>,
  feederMap: Record<string, { topFeederGameId: string | null; bottomFeederGameId: string | null }>,
  scenarioBits: number[]
): Record<string, string> {
  const whatIfWinners: Record<string, string> = {};

  for (let i = 0; i < sortedRemaining.length; i++) {
    const game = sortedRemaining[i];
    const feeders = feederMap[game.id];

    // Resolve top team: actual game data first, then what-if winners from feeders
    let topTeamId = game.topTeamId;
    if (!topTeamId && feeders?.topFeederGameId) {
      const feederGame = allGames[feeders.topFeederGameId];
      topTeamId = feederGame?.winnerId ?? whatIfWinners[feeders.topFeederGameId] ?? null;
    }

    let bottomTeamId = game.bottomTeamId;
    if (!bottomTeamId && feeders?.bottomFeederGameId) {
      const feederGame = allGames[feeders.bottomFeederGameId];
      bottomTeamId = feederGame?.winnerId ?? whatIfWinners[feeders.bottomFeederGameId] ?? null;
    }

    // Pick winner based on bit: 0 = top, 1 = bottom
    const winner = scenarioBits[i] === 0 ? topTeamId : bottomTeamId;
    if (winner) {
      whatIfWinners[game.id] = winner;
    }
  }

  return whatIfWinners;
}

interface BracketInput {
  userId: string;
  displayName: string;
  bracketId: string;
  bracketName: string;
  bracket: UserBracket;
  currentScore: number;
  surePickScore: number;
  propScore: number;
}

export function computeProbabilities(
  bracketInputs: BracketInput[],
  games: Record<string, Game>,
  teams: Record<string, Team>,
  matrix: ScoringMatrix
): {
  probabilities: BracketProbability[];
  remainingGames: number;
  totalScenarios: number;
  method: 'brute_force' | 'monte_carlo';
  samplesUsed?: number;
} {
  const remaining = getRemainingGames(games);
  const sortedRemaining = sortByRoundOrder(remaining);
  const numRemaining = sortedRemaining.length;
  const feederMap = buildFeederMap(games);

  const useBruteForce = numRemaining <= 15;
  const totalScenarios = useBruteForce ? Math.pow(2, numRemaining) : 10000;

  // Counters per bracket
  const firstCount = new Map<string, number>();
  const secondCount = new Map<string, number>();
  const thirdCount = new Map<string, number>();
  const maxScore = new Map<string, number>();

  for (const b of bracketInputs) {
    firstCount.set(b.bracketId, 0);
    secondCount.set(b.bracketId, 0);
    thirdCount.set(b.bracketId, 0);
    maxScore.set(b.bracketId, 0);
  }

  // Pre-compute effective picks for each bracket
  const allPicks = bracketInputs.map(b => ({
    ...b,
    picks: effectivePicks(b.bracket),
  }));

  for (let s = 0; s < totalScenarios; s++) {
    let scenarioBits: number[];

    if (useBruteForce) {
      // Use bit pattern from s
      scenarioBits = [];
      for (let i = 0; i < numRemaining; i++) {
        scenarioBits.push((s >> i) & 1);
      }
    } else {
      // Random bits for Monte Carlo
      scenarioBits = [];
      for (let i = 0; i < numRemaining; i++) {
        scenarioBits.push(Math.random() < 0.5 ? 0 : 1);
      }
    }

    const whatIfWinners = resolveScenario(sortedRemaining, games, feederMap, scenarioBits);

    // Score every bracket
    const scores: { bracketId: string; totalScore: number }[] = [];
    for (const b of allPicks) {
      const bracketScore = calculateWhatIfBracketScore(
        b.picks,
        games,
        teams,
        matrix,
        whatIfWinners
      );
      const total = bracketScore + b.surePickScore + b.propScore;
      scores.push({ bracketId: b.bracketId, totalScore: total });

      const prev = maxScore.get(b.bracketId) ?? 0;
      if (total > prev) maxScore.set(b.bracketId, total);
    }

    // Rank by total score descending
    scores.sort((a, b) => b.totalScore - a.totalScore);

    // Assign placements (ties: all at same score get same placement)
    let rank = 1;
    let i = 0;
    while (i < scores.length) {
      let j = i;
      while (j < scores.length && scores[j].totalScore === scores[i].totalScore) {
        j++;
      }
      // All entries from i to j-1 share this rank
      for (let k = i; k < j; k++) {
        if (rank === 1) firstCount.set(scores[k].bracketId, (firstCount.get(scores[k].bracketId) ?? 0) + 1);
        if (rank <= 2) secondCount.set(scores[k].bracketId, (secondCount.get(scores[k].bracketId) ?? 0) + 1);
        if (rank <= 3) thirdCount.set(scores[k].bracketId, (thirdCount.get(scores[k].bracketId) ?? 0) + 1);
      }
      rank = j + 1;
      i = j;
    }
  }

  const probabilities: BracketProbability[] = bracketInputs.map(b => ({
    userId: b.userId,
    displayName: b.displayName,
    bracketId: b.bracketId,
    bracketName: b.bracketName,
    currentScore: b.currentScore,
    maxPossibleScore: maxScore.get(b.bracketId) ?? 0,
    probFirst: (firstCount.get(b.bracketId) ?? 0) / totalScenarios,
    probSecond: (secondCount.get(b.bracketId) ?? 0) / totalScenarios,
    probThird: (thirdCount.get(b.bracketId) ?? 0) / totalScenarios,
    probTop3: (thirdCount.get(b.bracketId) ?? 0) / totalScenarios,
  }));

  return {
    probabilities,
    remainingGames: numRemaining,
    totalScenarios,
    method: useBruteForce ? 'brute_force' : 'monte_carlo',
    samplesUsed: useBruteForce ? undefined : totalScenarios,
  };
}
