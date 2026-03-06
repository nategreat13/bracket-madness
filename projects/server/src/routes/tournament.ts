import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { db, dbRef } from "../firebase";
import { updateLiveScores } from "../services/live-scores";

export const tournamentRouter = Router();

tournamentRouter.use(authenticate);

// GET /tournament — get current tournament data
tournamentRouter.get("/", async (req, res) => {
  const { testMode } = req;
  const snap = await dbRef("tournaments", testMode).get();
  if (!snap.exists()) {
    res.status(404).json({ error: "No tournament found" });
    return;
  }

  const tournaments = snap.val() as Record<string, any>;
  // Pick the most recent by year
  const latest = Object.values(tournaments).sort(
    (a, b) => b.year - a.year
  )[0];

  if (!latest) {
    res.status(404).json({ error: "No tournament found" });
    return;
  }

  res.json({ tournament: latest });
});

// POST /tournament/refresh-scores — manually trigger score update
tournamentRouter.post("/refresh-scores", async (_req, res) => {
  const result = await updateLiveScores();
  res.json({ success: true, ...result });
});
