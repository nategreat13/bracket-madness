import { Router, Request, Response } from "express";
import { db, dbRef } from "../firebase";
import { calculateBracketScore, calculatePotentialBracketScore, calculateSurePickScore, calculateTotalScore } from "../services/scoring";
import { effectivePicks } from "@madness/shared";
import { computeProbabilities } from "../services/what-if";

export const scoringRouter = Router({ mergeParams: true });

// POST /groups/:id/score — trigger scoring recalculation
scoringRouter.post("/", async (req: Request<{ id: string }>, res: Response) => {
  const { testMode } = req;
  const groupId = req.params.id;

  const groupSnap = await dbRef(`groups/${groupId}`, testMode).get();
  if (!groupSnap.exists()) {
    res.status(404).json({ error: "Group not found" });
    return;
  }
  const group = groupSnap.val();

  const tournamentSnap = await dbRef(`tournaments/${group.tournamentId}`, testMode).get();
  if (!tournamentSnap.exists()) {
    res.status(404).json({ error: "Tournament not found" });
    return;
  }
  const tournament = tournamentSnap.val();

  const indexSnap = await dbRef(`groupBrackets/${groupId}`, testMode).get();
  if (!indexSnap.exists()) {
    res.json({ message: "No brackets to score" });
    return;
  }

  const allUsers = indexSnap.val();
  const updates: Record<string, unknown> = {};

  // groupBrackets/{groupId}/{userId}/{bracketId}: true
  for (const [userId, userBracketIds] of Object.entries(allUsers) as [string, any][]) {
    const bracketIds = Object.keys(userBracketIds);
    for (const bracketId of bracketIds) {
      const bracketSnap = await dbRef(`brackets/${userId}/${bracketId}`, testMode).get();
      if (!bracketSnap.exists()) continue;
      const bracket = bracketSnap.val();

      const bracketScore = calculateBracketScore(
        effectivePicks(bracket),
        tournament.games,
        tournament.teams,
        group.scoringMatrix
      );
      const surePickScore = calculateSurePickScore(
        bracket.sureLosers || [],
        tournament.games,
        group.surePickConfig
      );
      const propScore = 0;
      const total = calculateTotalScore(bracketScore, surePickScore, propScore);

      updates[bracketId] = {
        userId,
        bracketName: bracket.name || "Bracket",
        ...total,
      };
    }
  }

  await dbRef(`scores/${groupId}`, testMode).set(updates);
  res.json({ message: "Scoring complete", scores: updates });
});

// GET /groups/:id/leaderboard
export async function leaderboardHandler(req: Request<{ id: string }>, res: Response) {
  const { testMode } = req;
  const groupId = req.params.id;

  // Load group + tournament
  const groupSnap = await dbRef(`groups/${groupId}`, testMode).get();
  if (!groupSnap.exists()) {
    res.status(404).json({ error: "Group not found" });
    return;
  }
  const group = groupSnap.val();

  const tournamentSnap = await dbRef(`tournaments/${group.tournamentId}`, testMode).get();
  if (!tournamentSnap.exists()) {
    res.status(404).json({ error: "Tournament not found" });
    return;
  }
  const tournament = tournamentSnap.val();

  // Load all brackets in group
  const indexSnap = await dbRef(`groupBrackets/${groupId}`, testMode).get();
  if (!indexSnap.exists()) {
    res.json({ entries: [] });
    return;
  }

  const totalGames = Object.values(tournament.games as Record<string, any>).filter((g: any) => g.round !== "PLAYIN").length;

  // Find championship game for champion pick resolution
  const champGame = Object.values(tournament.games as Record<string, any>).find(
    (g: any) => g.round === "CHAMPIONSHIP"
  );

  const allUsers = indexSnap.val();
  const entries = await Promise.all(
    Object.entries(allUsers).flatMap(([userId, userBracketIds]: [string, any]) =>
      Object.keys(userBracketIds).map(async (bracketId) => {
        const [bracketSnap, userSnap] = await Promise.all([
          dbRef(`brackets/${userId}/${bracketId}`, testMode).get(),
          db.ref(`users/${userId}`).get(),
        ]);

        const bracket = bracketSnap.exists() ? bracketSnap.val() : null;
        const user = userSnap.exists() ? userSnap.val() : null;

        const pickCount = bracket ? Object.keys(bracket.picks || {}).length : 0;

        // Compute scores live from bracket + tournament data
        let bracketScore = 0;
        let surePickScore = 0;
        const propScore = 0;
        if (bracket) {
          bracketScore = calculateBracketScore(
            effectivePicks(bracket),
            tournament.games,
            tournament.teams,
            group.scoringMatrix
          );
          surePickScore = calculateSurePickScore(
            bracket.sureLosers || [],
            tournament.games,
            group.surePickConfig
          );
        }
        const { totalScore } = calculateTotalScore(bracketScore, surePickScore, propScore);

        let potentialScore = totalScore;
        if (bracket && tournament.status !== "pre") {
          const potentialBracketScore = calculatePotentialBracketScore(
            effectivePicks(bracket),
            tournament.games,
            tournament.teams,
            group.scoringMatrix
          );
          potentialScore = potentialBracketScore + surePickScore + propScore;
        }

        // Resolve champion pick name only if tournament has started
        let championTeamName: string | null = null;
        if (tournament.status !== "pre" && bracket && champGame) {
          const champPick = effectivePicks(bracket)[champGame.id];
          if (champPick?.pickedTeamId) {
            const team = tournament.teams[champPick.pickedTeamId];
            championTeamName = team?.name ?? null;
          }
        }

        return {
          userId,
          displayName: user?.displayName || "Unknown",
          bracketId,
          bracketName: bracket?.name || "Bracket",
          totalScore,
          bracketScore,
          surePickScore,
          propScore,
          pickCount,
          totalGames,
          championTeamName,
          potentialScore,
          sureLoserCount: bracket?.sureLosers?.length || 0,
          sureLoserRequired: group.surePickConfig?.sureLosersEnabled ? group.surePickConfig.sureLoserCount : 0,
        };
      })
    )
  );

  entries.sort((a, b) => b.totalScore - a.totalScore || a.displayName.localeCompare(b.displayName));
  res.json({ entries });
}

// GET /groups/:id/probabilities — scenario probability calculator
export async function probabilitiesHandler(req: Request<{ id: string }>, res: Response) {
  const { testMode } = req;
  const groupId = req.params.id;

  const groupSnap = await dbRef(`groups/${groupId}`, testMode).get();
  if (!groupSnap.exists()) {
    res.status(404).json({ error: "Group not found" });
    return;
  }
  const group = groupSnap.val();

  const tournamentSnap = await dbRef(`tournaments/${group.tournamentId}`, testMode).get();
  if (!tournamentSnap.exists()) {
    res.status(404).json({ error: "Tournament not found" });
    return;
  }
  const tournament = tournamentSnap.val();

  const indexSnap = await dbRef(`groupBrackets/${groupId}`, testMode).get();
  if (!indexSnap.exists()) {
    res.json({ probabilities: [], remainingGames: 0, totalScenarios: 0, method: 'brute_force' });
    return;
  }

  const allUsers = indexSnap.val();
  const bracketInputs: any[] = [];

  await Promise.all(
    Object.entries(allUsers).map(async ([userId, userBracketIds]: [string, any]) => {
      const bracketIds = Object.keys(userBracketIds);
      const userSnap = await db.ref(`users/${userId}`).get();
      const displayName = userSnap.exists() ? userSnap.val().displayName || "Unknown" : "Unknown";

      await Promise.all(
        bracketIds.map(async (bracketId) => {
          const bracketSnap = await dbRef(`brackets/${userId}/${bracketId}`, testMode).get();
          if (!bracketSnap.exists()) return;
          const bracket = bracketSnap.val();

          const surePickScore = calculateSurePickScore(
            bracket.sureLosers || [],
            tournament.games,
            group.surePickConfig
          );

          bracketInputs.push({
            userId,
            displayName,
            bracketId,
            bracketName: bracket.name || "Bracket",
            bracket,
            currentScore: 0,
            surePickScore,
            propScore: 0,
          });
        })
      );
    })
  );

  // Apply what-if picks to games before computing probabilities
  const whatIfPicks: Record<string, string> = req.body?.whatIfPicks || {};
  let games = tournament.games;
  if (Object.keys(whatIfPicks).length > 0) {
    games = { ...games };
    for (const [gameId, winnerId] of Object.entries(whatIfPicks)) {
      if (games[gameId]) {
        games[gameId] = { ...games[gameId], winnerId };
      }
    }
  }

  const result = computeProbabilities(
    bracketInputs,
    games,
    tournament.teams,
    group.scoringMatrix
  );

  res.json(result);
}
