import { Router, Request, Response } from "express";
import { AuthenticatedRequest } from "../middleware/authenticate";
import { db } from "../firebase";

export const bracketsRouter = Router({ mergeParams: true });

// POST /groups/:id/bracket — submit/update bracket (allows partial saves)
bracketsRouter.post("/", async (req: Request<{ id: string }>, res: Response) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { picks } = req.body;

  const existing = await db.ref(`brackets/${groupId}/${userId}`).get();

  if (existing.exists()) {
    // Update existing bracket — merge picks without wiping other fields
    await db.ref(`brackets/${groupId}/${userId}`).update({
      picks: picks || {},
      submittedAt: Date.now(),
    });
  } else {
    // Create new bracket
    const bracket = {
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
    await db.ref(`brackets/${groupId}/${userId}`).set(bracket);
  }

  const snap = await db.ref(`brackets/${groupId}/${userId}`).get();
  res.json({ bracket: snap.val() });
});

// GET /groups/:id/bracket — get user's bracket
bracketsRouter.get("/", async (req: Request<{ id: string }>, res: Response) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;

  const snap = await db.ref(`brackets/${groupId}/${userId}`).get();
  if (!snap.exists()) {
    res.status(404).json({ error: "No bracket found" });
    return;
  }

  res.json({ bracket: snap.val() });
});

// GET /groups/:id/brackets — get all brackets (after lock)
bracketsRouter.get("s", async (req: Request<{ id: string }>, res: Response) => {
  const groupId = req.params.id;

  const snap = await db.ref(`brackets/${groupId}`).get();
  if (!snap.exists()) {
    res.json({ brackets: [] });
    return;
  }

  const brackets = Object.values(snap.val());
  res.json({ brackets });
});

// POST /groups/:id/bracket/sure-picks — submit sure winners/losers
bracketsRouter.post("/sure-picks", async (req: Request<{ id: string }>, res: Response) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { sureWinners, sureLosers } = req.body;

  await db.ref(`surePicks/${groupId}/${userId}`).set({
    sureWinners: sureWinners || [],
    sureLosers: sureLosers || [],
  });

  await db.ref(`brackets/${groupId}/${userId}`).update({
    sureWinners: sureWinners || [],
    sureLosers: sureLosers || [],
  });

  res.json({ sureWinners, sureLosers });
});

// POST /groups/:id/bracket/repicks — submit repicks
bracketsRouter.post("/repicks", async (req: Request<{ id: string }>, res: Response) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { repicks } = req.body;

  if (!repicks) {
    res.status(400).json({ error: "repicks are required" });
    return;
  }

  const bracketSnap = await db.ref(`brackets/${groupId}/${userId}`).get();
  if (!bracketSnap.exists()) {
    res.status(404).json({ error: "No bracket found" });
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

  await db.ref(`brackets/${groupId}/${userId}`).update({
    repicks: { ...bracket.repicks, ...repicks },
    repicksUsed: bracket.repicksUsed + repickCount,
  });

  await db.ref(`repicks/${groupId}/${userId}`).set({
    ...bracket.repicks,
    ...repicks,
  });

  res.json({ repicksUsed: bracket.repicksUsed + repickCount });
});
