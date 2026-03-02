import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { db } from "../firebase";

export const tournamentRouter = Router();

tournamentRouter.use(authenticate);

// GET /tournament — get current tournament data
tournamentRouter.get("/", async (_req, res) => {
  const snap = await db.ref("tournaments").orderByChild("status").limitToLast(1).get();
  if (!snap.exists()) {
    res.status(404).json({ error: "No tournament found" });
    return;
  }

  const tournaments = snap.val();
  const [id, tournament] = Object.entries(tournaments)[0] as [string, any];
  res.json({ tournament: { id, ...tournament } });
});
