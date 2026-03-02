import { Router, Request, Response } from "express";
import { AuthenticatedRequest } from "../middleware/authenticate";
import { db } from "../firebase";

export const bracketsRouter = Router({ mergeParams: true });

// POST /groups/:id/bracket — create or update a bracket
bracketsRouter.post("/", async (req: Request<{ id: string }>, res: Response) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { picks, bracketId, name } = req.body;

  if (bracketId) {
    // Update existing bracket
    const existing = await db.ref(`brackets/${groupId}/${userId}/${bracketId}`).get();
    if (!existing.exists()) {
      res.status(404).json({ error: "Bracket not found" });
      return;
    }
    await db.ref(`brackets/${groupId}/${userId}/${bracketId}`).update({
      picks: picks || {},
      ...(name !== undefined ? { name } : {}),
      submittedAt: Date.now(),
    });
    const snap = await db.ref(`brackets/${groupId}/${userId}/${bracketId}`).get();
    res.json({ bracket: snap.val() });
    return;
  }

  // Create new bracket — check limit
  const groupSnap = await db.ref(`groups/${groupId}`).get();
  const group = groupSnap.val();
  const maxBrackets = group.maxBracketsPerUser || 1;

  const existingSnap = await db.ref(`brackets/${groupId}/${userId}`).get();
  const existingCount = existingSnap.exists() ? Object.keys(existingSnap.val()).length : 0;

  if (existingCount >= maxBrackets) {
    res.status(400).json({ error: `Maximum of ${maxBrackets} bracket(s) allowed` });
    return;
  }

  // Auto-name if no name provided
  const bracketName = name || `Bracket ${existingCount + 1}`;
  const newId = `bracket_${db.ref("brackets").push().key!}`;

  const bracket = {
    id: newId,
    name: bracketName,
    userId,
    groupId,
    picks: picks || {},
    sureWinners: [],
    sureLosers: [],
    repicksUsed: 0,
    repicks: {},
    submittedAt: Date.now(),
    lockedAt: null,
  };

  await db.ref(`brackets/${groupId}/${userId}/${newId}`).set(bracket);
  res.json({ bracket });
});

// GET /groups/:id/bracket — get all user's brackets for this group
bracketsRouter.get("/", async (req: Request<{ id: string }>, res: Response) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;

  const snap = await db.ref(`brackets/${groupId}/${userId}`).get();
  if (!snap.exists()) {
    res.json({ brackets: [] });
    return;
  }

  const brackets = Object.values(snap.val());
  res.json({ brackets });
});

// GET /groups/:id/bracket/:bracketId — get single bracket
bracketsRouter.get("/:bracketId", async (req: Request<{ id: string; bracketId: string }>, res: Response) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { bracketId } = req.params;

  const snap = await db.ref(`brackets/${groupId}/${userId}/${bracketId}`).get();
  if (!snap.exists()) {
    res.status(404).json({ error: "Bracket not found" });
    return;
  }

  res.json({ bracket: snap.val() });
});

// GET /groups/:id/brackets — get all brackets in group (all users)
bracketsRouter.get("s", async (req: Request<{ id: string }>, res: Response) => {
  const groupId = req.params.id;

  const snap = await db.ref(`brackets/${groupId}`).get();
  if (!snap.exists()) {
    res.json({ brackets: [] });
    return;
  }

  // Double-nested: brackets/{groupId}/{userId}/{bracketId}
  const brackets: any[] = [];
  const userBrackets = snap.val();
  for (const userId of Object.keys(userBrackets)) {
    const userEntries = userBrackets[userId];
    for (const bracketId of Object.keys(userEntries)) {
      brackets.push(userEntries[bracketId]);
    }
  }

  res.json({ brackets });
});

// POST /groups/:id/bracket/:bracketId/sure-picks — submit sure winners/losers for a specific bracket
bracketsRouter.post("/:bracketId/sure-picks", async (req: Request<{ id: string; bracketId: string }>, res: Response) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { bracketId } = req.params;
  const { sureWinners, sureLosers } = req.body;

  const bracketSnap = await db.ref(`brackets/${groupId}/${userId}/${bracketId}`).get();
  if (!bracketSnap.exists()) {
    res.status(404).json({ error: "Bracket not found" });
    return;
  }

  await db.ref(`surePicks/${groupId}/${userId}/${bracketId}`).set({
    sureWinners: sureWinners || [],
    sureLosers: sureLosers || [],
  });

  await db.ref(`brackets/${groupId}/${userId}/${bracketId}`).update({
    sureWinners: sureWinners || [],
    sureLosers: sureLosers || [],
  });

  res.json({ sureWinners, sureLosers });
});

// POST /groups/:id/bracket/:bracketId/repicks — submit repicks for a specific bracket
bracketsRouter.post("/:bracketId/repicks", async (req: Request<{ id: string; bracketId: string }>, res: Response) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { bracketId } = req.params;
  const { repicks } = req.body;

  if (!repicks) {
    res.status(400).json({ error: "repicks are required" });
    return;
  }

  const bracketSnap = await db.ref(`brackets/${groupId}/${userId}/${bracketId}`).get();
  if (!bracketSnap.exists()) {
    res.status(404).json({ error: "Bracket not found" });
    return;
  }

  const bracket = bracketSnap.val();
  const groupSnap = await db.ref(`groups/${groupId}`).get();
  const group = groupSnap.val();

  if (!group.repickConfig.enabled) {
    res.status(400).json({ error: "Repicks are not enabled for this group" });
    return;
  }

  const repickCount = Object.keys(repicks).length;
  if (bracket.repicksUsed + repickCount > group.repickConfig.repickCount) {
    res.status(400).json({ error: "Exceeds allowed repick count" });
    return;
  }

  await db.ref(`brackets/${groupId}/${userId}/${bracketId}`).update({
    repicks: { ...bracket.repicks, ...repicks },
    repicksUsed: bracket.repicksUsed + repickCount,
  });

  await db.ref(`repicks/${groupId}/${userId}/${bracketId}`).set({
    ...bracket.repicks,
    ...repicks,
  });

  res.json({ repicksUsed: bracket.repicksUsed + repickCount });
});
