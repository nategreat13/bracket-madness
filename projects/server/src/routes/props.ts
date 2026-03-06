import { Router, Request, Response } from "express";
import { AuthenticatedRequest } from "../middleware/authenticate";
import { dbRef } from "../firebase";

export const propsRouter = Router({ mergeParams: true });

// GET /groups/:id/props — get enabled prop bets
propsRouter.get("/", async (req: Request<{ id: string }>, res: Response) => {
  const { testMode } = req;
  const groupId = req.params.id;

  const snap = await dbRef(`propBets/${groupId}`, testMode).get();
  if (!snap.exists()) {
    res.json({ props: [] });
    return;
  }

  res.json({ props: Object.values(snap.val()) });
});

// POST /groups/:id/props/picks — submit prop picks
propsRouter.post("/picks", async (req: Request<{ id: string }>, res: Response) => {
  const { uid, testMode } = req as unknown as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { picks } = req.body;

  if (!picks || !Array.isArray(picks)) {
    res.status(400).json({ error: "picks array is required" });
    return;
  }

  const updates: Record<string, unknown> = {};
  for (const pick of picks) {
    updates[pick.propId] = pick;
  }

  await dbRef(`propPicks/${groupId}/${userId}`, testMode).set(updates);
  res.json({ picks });
});
