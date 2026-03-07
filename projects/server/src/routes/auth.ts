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
  const id = `user_${uid}`;
  const user = {
    id,
    email: authEmail || "",
    displayName,
    createdAt: now,
    updatedAt: now,
  };

  await db.ref(`users/${id}`).set(user);
  res.json({ user });
});

// PUT /auth/profile — update profile
authRouter.put("/profile", authenticate, async (req, res) => {
  const { uid } = req as AuthenticatedRequest;
  const { displayName } = req.body;

  if (!displayName || !displayName.trim()) {
    res.status(400).json({ error: "displayName is required" });
    return;
  }

  const userId = `user_${uid}`;
  await db.ref(`users/${userId}`).update({
    displayName: displayName.trim(),
    updatedAt: Date.now(),
  });

  const snap = await db.ref(`users/${userId}`).get();
  res.json({ user: snap.val() });
});

// GET /auth/profile — get current user's profile
authRouter.get("/profile", authenticate, async (req, res) => {
  const { uid } = req as AuthenticatedRequest;

  const snap = await db.ref(`users/user_${uid}`).get();
  if (!snap.exists()) {
    res.status(404).json({ error: "Profile not found" });
    return;
  }

  res.json({ user: snap.val() });
});
