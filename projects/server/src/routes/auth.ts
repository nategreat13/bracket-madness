import { Router } from "express";
import { authenticate, AuthenticatedRequest } from "../middleware/authenticate";
import { db, auth as adminAuth } from "../firebase";

export const authRouter = Router();

// POST /auth/register — post-registration profile setup
authRouter.post("/register", authenticate, async (req, res) => {
  const { uid, authEmail } = req as AuthenticatedRequest;
  const { displayName } = req.body;

  if (!displayName) {
    res.status(400).json({ error: "displayName is required" });
    return;
  }

  const now = Date.now();
  const user = {
    id: uid,
    email: authEmail || "",
    displayName,
    createdAt: now,
    updatedAt: now,
  };

  await db.ref(`users/${uid}`).set(user);
  res.json({ user });
});
