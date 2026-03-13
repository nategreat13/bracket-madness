import { Router, Request, Response } from "express";
import { authenticate, AuthenticatedRequest } from "../middleware/authenticate";
import { db, dbRef } from "../firebase";
import { getTournamentStartDate } from "@madness/shared";

async function isTournamentLocked(groupId: string, testMode?: boolean | string): Promise<boolean> {
  const groupSnap = await dbRef(`groups/${groupId}`, testMode).get();
  if (!groupSnap.exists()) return false;
  const group = groupSnap.val();
  const tournamentSnap = await dbRef(`tournaments/${group.tournamentId}`, testMode).get();
  if (!tournamentSnap.exists()) return false;
  const tournament = tournamentSnap.val();
  if (tournament.status !== "pre") return true;
  if (testMode) return false;
  const startDate = getTournamentStartDate(tournament.games);
  return startDate !== null && Date.now() >= startDate.getTime();
}

// ── Standalone brackets router (mounted at /brackets) ──

export const standaloneBracketsRouter = Router();
standaloneBracketsRouter.use(authenticate);

// POST /brackets — create a new bracket (no group)
standaloneBracketsRouter.post("/", async (req: Request, res: Response) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const { name } = req.body;

  const existingSnap = await dbRef(`brackets/${userId}`, testMode).get();
  const existingCount = existingSnap.exists() ? Object.keys(existingSnap.val()).length : 0;

  const bracketName = name || `Bracket ${existingCount + 1}`;
  const newId = `bracket_${db.ref("brackets").push().key!}`;

  const bracket = {
    id: newId,
    name: bracketName,
    userId,
    groupId: null,
    picks: {},
    sureLosers: [],
    repicksUsed: 0,
    repicks: {},
    submittedAt: Date.now(),
    lockedAt: null,
  };

  await dbRef(`brackets/${userId}/${newId}`, testMode).set(bracket);
  res.json({ bracket });
});

// GET /brackets — list all user's brackets
standaloneBracketsRouter.get("/", async (req: Request, res: Response) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;

  const snap = await dbRef(`brackets/${userId}`, testMode).get();
  if (!snap.exists()) {
    res.json({ brackets: [] });
    return;
  }

  const brackets = Object.values(snap.val());
  res.json({ brackets });
});

// PUT /brackets/:id — update bracket (name and/or picks)
standaloneBracketsRouter.put("/:id", async (req: Request<{ id: string }>, res: Response) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const bracketId = req.params.id;
  const { name, picks } = req.body;

  const bracketRefNode = dbRef(`brackets/${userId}/${bracketId}`, testMode);
  const existing = await bracketRefNode.get();
  if (!existing.exists()) {
    res.status(404).json({ error: "Bracket not found" });
    return;
  }

  if (picks !== undefined) {
    const bracket = existing.val();
    if (bracket.groupId) {
      if (await isTournamentLocked(bracket.groupId, testMode)) {
        res.status(403).json({ error: "Tournament has started — bracket is locked" });
        return;
      }
    } else {
      // Ungrouped bracket — check time-based lock against latest tournament
      const tournamentsSnap = await dbRef("tournaments", testMode).get();
      if (tournamentsSnap.exists()) {
        const tournaments = tournamentsSnap.val();
        const ids = Object.keys(tournaments);
        const latest = tournaments[ids[ids.length - 1]];
        if (latest) {
          if (latest.status !== "pre") {
            res.status(403).json({ error: "Tournament has started — bracket is locked" });
            return;
          }
          const startDate = getTournamentStartDate(latest.games);
          if (startDate && Date.now() >= startDate.getTime()) {
            res.status(403).json({ error: "Tournament has started — bracket is locked" });
            return;
          }
        }
      }
    }
  }

  const updates: Record<string, unknown> = { submittedAt: Date.now() };
  if (name !== undefined) updates.name = name;
  if (picks !== undefined) updates.picks = picks;

  await bracketRefNode.update(updates);
  const snap = await bracketRefNode.get();
  res.json({ bracket: snap.val() });
});

// DELETE /brackets/:id — delete a bracket
standaloneBracketsRouter.delete("/:id", async (req: Request<{ id: string }>, res: Response) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const bracketId = req.params.id;

  const bracketRefNode = dbRef(`brackets/${userId}/${bracketId}`, testMode);
  const existing = await bracketRefNode.get();
  if (!existing.exists()) {
    res.status(404).json({ error: "Bracket not found" });
    return;
  }

  const bracket = existing.val();
  const cleanups: Promise<void>[] = [];

  // If bracket is in a group, clean up group indexes
  if (bracket.groupId) {
    const groupId = bracket.groupId;
    cleanups.push(
      dbRef(`groupBrackets/${groupId}/${userId}/${bracketId}`, testMode).remove(),
      dbRef(`surePicks/${groupId}/${userId}/${bracketId}`, testMode).remove(),
      dbRef(`repicks/${groupId}/${userId}/${bracketId}`, testMode).remove(),
    );
  }

  cleanups.push(bracketRefNode.remove());
  await Promise.all(cleanups);

  res.json({ ok: true });
});

// ── Group-scoped brackets router (mounted at /groups/:id/bracket) ──

export const bracketsRouter = Router({ mergeParams: true });

// POST /groups/:id/bracket — update picks on a bracket (bracketId required)
bracketsRouter.post("/", async (req: Request<{ id: string }>, res: Response) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { picks, bracketId } = req.body;

  if (!bracketId) {
    res.status(400).json({ error: "bracketId is required" });
    return;
  }

  if (await isTournamentLocked(groupId, testMode)) {
    res.status(403).json({ error: "Tournament has started — bracket is locked" });
    return;
  }

  const bracketRefNode = dbRef(`brackets/${userId}/${bracketId}`, testMode);
  const existing = await bracketRefNode.get();
  if (!existing.exists()) {
    res.status(404).json({ error: "Bracket not found" });
    return;
  }

  await bracketRefNode.update({
    picks: picks || {},
    submittedAt: Date.now(),
  });
  const snap = await bracketRefNode.get();
  res.json({ bracket: snap.val() });
});

// GET /groups/:id/bracket — get current user's brackets for this group
bracketsRouter.get("/", async (req: Request<{ id: string }>, res: Response) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;

  const indexSnap = await dbRef(`groupBrackets/${groupId}/${userId}`, testMode).get();
  if (!indexSnap.exists()) {
    res.json({ brackets: [] });
    return;
  }

  const bracketIds = Object.keys(indexSnap.val());
  const brackets = await Promise.all(
    bracketIds.map(async (bid) => {
      const snap = await dbRef(`brackets/${userId}/${bid}`, testMode).get();
      return snap.val();
    })
  );

  res.json({ brackets: brackets.filter(Boolean) });
});

// GET /groups/:id/brackets — get all brackets in group (all users)
export async function allBracketsHandler(req: Request<{ id: string }>, res: Response) {
  const { testMode } = req;
  const groupId = req.params.id;

  const indexSnap = await dbRef(`groupBrackets/${groupId}`, testMode).get();
  if (!indexSnap.exists()) {
    res.json({ brackets: [] });
    return;
  }

  // Load tournament to check status
  const groupSnap = await dbRef(`groups/${groupId}`, testMode).get();
  const group = groupSnap.exists() ? groupSnap.val() : null;
  let tournamentStatus: string | null = null;
  if (group) {
    const tournamentSnap = await dbRef(`tournaments/${group.tournamentId}`, testMode).get();
    if (tournamentSnap.exists()) tournamentStatus = tournamentSnap.val().status;
  }

  const allUsers = indexSnap.val();
  const brackets: any[] = [];

  await Promise.all(
    Object.entries(allUsers).map(async ([userId, userBracketIds]: [string, any]) => {
      const bracketIds = Object.keys(userBracketIds);
      await Promise.all(
        bracketIds.map(async (bid) => {
          const snap = await dbRef(`brackets/${userId}/${bid}`, testMode).get();
          if (snap.exists()) {
            const bracket = snap.val();
            // Strip picks pre-tournament to prevent peeking
            if (tournamentStatus === "pre") {
              bracket.picks = {};
              bracket.sureLosers = [];
              bracket.repicks = {};
            }
            brackets.push(bracket);
          }
        })
      );
    })
  );

  res.json({ brackets });
}

// GET /groups/:id/bracket/:bracketId/view?userId=X — view another user's bracket
bracketsRouter.get("/:bracketId/view", async (req: Request<{ id: string; bracketId: string }>, res: Response) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const requestingUserId = `user_${uid}`;
  const groupId = req.params.id;
  const { bracketId } = req.params;
  const ownerUserId = req.query.userId as string;

  if (!ownerUserId) {
    res.status(400).json({ error: "userId query param is required" });
    return;
  }

  // Verify requesting user is a member of the group
  const isMember = await dbRef(`groupMembers/${groupId}/${requestingUserId}`, testMode).get();
  if (!isMember.exists()) {
    res.status(403).json({ error: "Not a member of this group" });
    return;
  }

  // Verify bracket belongs to this group
  const indexSnap = await dbRef(`groupBrackets/${groupId}/${ownerUserId}/${bracketId}`, testMode).get();
  if (!indexSnap.exists()) {
    res.status(404).json({ error: "Bracket not found in this group" });
    return;
  }

  // Load bracket
  const bracketSnap = await dbRef(`brackets/${ownerUserId}/${bracketId}`, testMode).get();
  if (!bracketSnap.exists()) {
    res.status(404).json({ error: "Bracket not found" });
    return;
  }

  const bracket = bracketSnap.val();

  // Load tournament to check status
  const groupSnap = await dbRef(`groups/${groupId}`, testMode).get();
  const group = groupSnap.val();
  const tournamentSnap = await dbRef(`tournaments/${group.tournamentId}`, testMode).get();
  const tournament = tournamentSnap.exists() ? tournamentSnap.val() : null;

  // Only include picks/sureLosers if tournament has started (prevent peeking)
  if (tournament?.status === "pre") {
    bracket.picks = {};
    bracket.sureLosers = [];
    bracket.repicks = {};
  }

  res.json({ bracket });
});

// POST /groups/:id/bracket/:bracketId/sure-picks
bracketsRouter.post("/:bracketId/sure-picks", async (req: Request<{ id: string; bracketId: string }>, res: Response) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { bracketId } = req.params;
  const { sureLosers } = req.body;

  if (await isTournamentLocked(groupId, testMode)) {
    res.status(403).json({ error: "Tournament has started — bracket is locked" });
    return;
  }

  const bracketRefNode = dbRef(`brackets/${userId}/${bracketId}`, testMode);
  const bracketSnap = await bracketRefNode.get();
  if (!bracketSnap.exists()) {
    res.status(404).json({ error: "Bracket not found" });
    return;
  }

  await dbRef(`surePicks/${groupId}/${userId}/${bracketId}`, testMode).set({
    sureLosers: sureLosers || [],
  });

  await bracketRefNode.update({
    sureLosers: sureLosers || [],
  });

  res.json({ sureLosers });
});

// POST /groups/:id/bracket/:bracketId/repicks
bracketsRouter.post("/:bracketId/repicks", async (req: Request<{ id: string; bracketId: string }>, res: Response) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { bracketId } = req.params;
  const { repicks } = req.body;

  if (!repicks) {
    res.status(400).json({ error: "repicks are required" });
    return;
  }

  const bracketRefNode = dbRef(`brackets/${userId}/${bracketId}`, testMode);
  const bracketSnap = await bracketRefNode.get();
  if (!bracketSnap.exists()) {
    res.status(404).json({ error: "Bracket not found" });
    return;
  }

  const bracket = bracketSnap.val();
  const groupSnap = await dbRef(`groups/${groupId}`, testMode).get();
  const group = groupSnap.val();

  if (!group.repickConfig.enabled) {
    res.status(400).json({ error: "Repicks are not enabled for this group" });
    return;
  }

  const repickCount = Object.keys(repicks).length;
  if (repickCount > group.repickConfig.repickCount) {
    res.status(400).json({
      error: `You can only make ${group.repickConfig.repickCount} repick${group.repickConfig.repickCount === 1 ? "" : "s"} but submitted ${repickCount}.`,
    });
    return;
  }

  await bracketRefNode.update({
    repicks,
    repicksUsed: repickCount,
  });

  await dbRef(`repicks/${groupId}/${userId}/${bracketId}`, testMode).set(repicks);

  res.json({ repicksUsed: repickCount });
});
