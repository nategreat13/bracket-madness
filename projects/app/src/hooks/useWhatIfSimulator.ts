import { useState, useMemo, useCallback } from "react";
import type { Game, Team, ScoringMatrix, UserBracket } from "@madness/shared";
import { calculateWhatIfBracketScore, effectivePicks } from "@madness/shared";
import { buildFeederMap, gamesByRound, ROUND_ORDER } from "../utils/bracket-utils";

export interface BracketEntry {
  userId: string;
  displayName: string;
  bracketId: string;
  bracketName: string;
  bracket: UserBracket;
  surePickScore: number;
  propScore: number;
  currentScore: number;
}

export interface SimulatedEntry {
  userId: string;
  displayName: string;
  bracketId: string;
  bracketName: string;
  simulatedScore: number;
  currentScore: number;
  delta: number;
  rank: number;
}

export interface WhatIfMatchup {
  gameId: string;
  topTeamId: string | null;
  bottomTeamId: string | null;
}

export function useWhatIfSimulator(
  games: Record<string, Game>,
  teams: Record<string, Team>,
  scoringMatrix: ScoringMatrix,
  brackets: BracketEntry[]
) {
  const [whatIfPicks, setWhatIfPicks] = useState<Record<string, string>>({});

  const feederMap = useMemo(() => buildFeederMap(games), [games]);

  const remainingGames = useMemo(
    () => Object.values(games).filter(g => g.winnerId === null),
    [games]
  );

  const remainingByRound = useMemo(() => {
    const byRound = gamesByRound(games);
    const result: Record<string, Game[]> = {};
    for (const round of ROUND_ORDER) {
      const roundRemaining = byRound[round].filter(g => g.winnerId === null);
      if (roundRemaining.length > 0) {
        result[round] = roundRemaining;
      }
    }
    return result;
  }, [games]);

  const whatIfMatchups = useMemo((): Record<string, WhatIfMatchup> => {
    const matchups: Record<string, WhatIfMatchup> = {};

    for (const game of remainingGames) {
      const feeders = feederMap[game.id];

      let topTeamId = game.topTeamId;
      if (!topTeamId && feeders?.topFeederGameId) {
        const feederGame = games[feeders.topFeederGameId];
        topTeamId = feederGame?.winnerId ?? whatIfPicks[feeders.topFeederGameId] ?? null;
      }

      let bottomTeamId = game.bottomTeamId;
      if (!bottomTeamId && feeders?.bottomFeederGameId) {
        const feederGame = games[feeders.bottomFeederGameId];
        bottomTeamId = feederGame?.winnerId ?? whatIfPicks[feeders.bottomFeederGameId] ?? null;
      }

      matchups[game.id] = { gameId: game.id, topTeamId, bottomTeamId };
    }

    return matchups;
  }, [games, remainingGames, feederMap, whatIfPicks]);

  const simulatedLeaderboard = useMemo((): SimulatedEntry[] => {
    const entries: SimulatedEntry[] = brackets.map(b => {
      const picks = effectivePicks(b.bracket);
      const bracketScore = calculateWhatIfBracketScore(
        picks,
        games,
        teams,
        scoringMatrix,
        whatIfPicks
      );
      const simulatedScore = bracketScore + b.surePickScore + b.propScore;
      return {
        userId: b.userId,
        displayName: b.displayName,
        bracketId: b.bracketId,
        bracketName: b.bracketName,
        simulatedScore,
        currentScore: b.currentScore,
        delta: simulatedScore - b.currentScore,
        rank: 0,
      };
    });

    entries.sort((a, b) => b.simulatedScore - a.simulatedScore);
    entries.forEach((e, i) => { e.rank = i + 1; });
    return entries;
  }, [brackets, games, teams, scoringMatrix, whatIfPicks]);

  const whatIfComplete = useMemo(
    () => remainingGames.length > 0 && remainingGames.every(g => whatIfPicks[g.id]),
    [remainingGames, whatIfPicks]
  );

  /**
   * Build a map of which games feed into downstream games,
   * so we can clear dependent picks when a user changes an earlier pick.
   */
  const downstreamMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const [gameId, feeders] of Object.entries(feederMap)) {
      if (feeders.topFeederGameId) {
        if (!map[feeders.topFeederGameId]) map[feeders.topFeederGameId] = [];
        map[feeders.topFeederGameId].push(gameId);
      }
      if (feeders.bottomFeederGameId) {
        if (!map[feeders.bottomFeederGameId]) map[feeders.bottomFeederGameId] = [];
        map[feeders.bottomFeederGameId].push(gameId);
      }
    }
    return map;
  }, [feederMap]);

  const setWhatIfWinner = useCallback((gameId: string, teamId: string) => {
    setWhatIfPicks(prev => {
      const next = { ...prev };

      // If the winner changed, recursively clear downstream picks
      if (prev[gameId] && prev[gameId] !== teamId) {
        const clearDownstream = (gid: string) => {
          const children = downstreamMap[gid] || [];
          for (const childId of children) {
            if (next[childId]) {
              delete next[childId];
              clearDownstream(childId);
            }
          }
        };
        clearDownstream(gameId);
      }

      next[gameId] = teamId;
      return next;
    });
  }, [downstreamMap]);

  const clearWhatIf = useCallback(() => {
    setWhatIfPicks({});
  }, []);

  return {
    whatIfPicks,
    whatIfMatchups,
    remainingGames,
    remainingByRound,
    simulatedLeaderboard,
    whatIfComplete,
    setWhatIfWinner,
    clearWhatIf,
  };
}
