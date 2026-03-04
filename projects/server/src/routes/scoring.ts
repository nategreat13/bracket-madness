import { Router, Request, Response } from "express";
import { db } from "../firebase";
import { calculateBracketScore, calculateSurePickScore, calculateTotalScore } from "../services/scoring";

export const scoringRouter = Router({ mergeParams: true });

// GET /groups/:id/leaderboard
scoringRouter.get("/../leaderboard", async (req: Request<{ id: string }>, res: Response) => {
  const groupId = req.params.id;

  const scoresSnap = await db.ref(`scores/${groupId}`).get();
  if (!scoresSnap.exists()) {
    res.json({ entries: [] });
    return;
  }

  const scores = scoresSnap.val();
  const entries = await Promise.all(
    Object.entries(scores).map(async ([bracketId, scoreData]: [string, any]) => {
      const userSnap = await db.ref(`users/${scoreData.userId}`).get();
      const user = userSnap.val();
      return {
        userId: scoreData.userId,
        displayName: user?.displayName || "Unknown",
        bracketId,
        bracketName: scoreData.bracketName || "Bracket",
        totalScore: scoreData.totalScore || 0,
        bracketScore: scoreData.bracketScore || 0,
        surePickScore: scoreData.surePickScore || 0,
        propScore: scoreData.propScore || 0,
      };
    })
  );

  entries.sort((a, b) => b.totalScore - a.totalScore);
  res.json({ entries });
});

// POST /groups/:id/score — trigger scoring recalculation
scoringRouter.post("/", async (req: Request<{ id: string }>, res: Response) => {
  const groupId = req.params.id;

  const groupSnap = await db.ref(`groups/${groupId}`).get();
  if (!groupSnap.exists()) {
    res.status(404).json({ error: "Group not found" });
    return;
  }
  const group = groupSnap.val();

  const tournamentSnap = await db.ref(`tournaments/${group.tournamentId}`).get();
  if (!tournamentSnap.exists()) {
    res.status(404).json({ error: "Tournament not found" });
    return;
  }
  const tournament = tournamentSnap.val();

  const indexSnap = await db.ref(`groupBrackets/${groupId}`).get();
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
      const bracketSnap = await db.ref(`brackets/${userId}/${bracketId}`).get();
      if (!bracketSnap.exists()) continue;
      const bracket = bracketSnap.val();

      const bracketScore = calculateBracketScore(
        bracket.picks,
        tournament.games,
        tournament.teams,
        group.scoringMatrix
      );
      const surePickScore = calculateSurePickScore(
        bracket.sureWinners || [],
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

  await db.ref(`scores/${groupId}`).set(updates);
  res.json({ message: "Scoring complete", scores: updates });
});
