import { Router } from "express";
import { authenticate, AuthenticatedRequest } from "../middleware/authenticate";
import { db, dbRef, auth as adminAuth } from "../firebase";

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

// DELETE /auth/account — permanently delete account and all associated data
authRouter.delete("/account", authenticate, async (req, res) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;

  // Find all groups the user belongs to
  const userGroupsSnap = await dbRef(`userGroups/${userId}`, testMode).get();
  const groupIds = userGroupsSnap.exists() ? Object.keys(userGroupsSnap.val()) : [];

  const cleanups: Promise<void>[] = [];

  for (const groupId of groupIds) {
    const groupSnap = await dbRef(`groups/${groupId}`, testMode).get();
    const group = groupSnap.exists() ? groupSnap.val() : null;

    if (group && group.leaderId === userId) {
      // User is leader — delete the entire group (same as DELETE /groups/:id)
      const membersSnap = await dbRef(`groupMembers/${groupId}`, testMode).get();
      const memberIds = membersSnap.exists() ? Object.keys(membersSnap.val()) : [];

      for (const memberId of memberIds) {
        const memberBracketsSnap = await dbRef(`groupBrackets/${groupId}/${memberId}`, testMode).get();
        if (memberBracketsSnap.exists()) {
          for (const bracketId of Object.keys(memberBracketsSnap.val())) {
            cleanups.push(
              dbRef(`brackets/${memberId}/${bracketId}`, testMode).update({
                groupId: null,
                sureLosers: [],
                repicksUsed: 0,
                repicks: {},
              }),
              dbRef(`surePicks/${groupId}/${memberId}/${bracketId}`, testMode).remove(),
              dbRef(`repicks/${groupId}/${memberId}/${bracketId}`, testMode).remove(),
            );
          }
        }
        cleanups.push(dbRef(`userGroups/${memberId}/${groupId}`, testMode).remove());
      }

      cleanups.push(
        dbRef(`groupMembers/${groupId}`, testMode).remove(),
        dbRef(`groupBrackets/${groupId}`, testMode).remove(),
        dbRef(`scores/${groupId}`, testMode).remove(),
        dbRef(`propBets/${groupId}`, testMode).remove(),
        dbRef(`propPicks/${groupId}`, testMode).remove(),
        dbRef(`groups/${groupId}`, testMode).remove(),
      );
    } else {
      // User is a regular member — leave the group (same as POST /groups/:id/leave)
      const userBracketsSnap = await dbRef(`groupBrackets/${groupId}/${userId}`, testMode).get();
      if (userBracketsSnap.exists()) {
        for (const bracketId of Object.keys(userBracketsSnap.val())) {
          cleanups.push(
            dbRef(`brackets/${userId}/${bracketId}`, testMode).update({
              groupId: null,
              sureLosers: [],
              repicksUsed: 0,
              repicks: {},
            }),
            dbRef(`surePicks/${groupId}/${userId}/${bracketId}`, testMode).remove(),
            dbRef(`repicks/${groupId}/${userId}/${bracketId}`, testMode).remove(),
          );
        }
      }

      cleanups.push(
        dbRef(`groupBrackets/${groupId}/${userId}`, testMode).remove(),
        dbRef(`groupMembers/${groupId}/${userId}`, testMode).remove(),
        dbRef(`userGroups/${userId}/${groupId}`, testMode).remove(),
      );
    }
  }

  // Delete all user brackets and profile
  cleanups.push(
    dbRef(`brackets/${userId}`, testMode).remove(),
    db.ref(`users/${userId}`).remove(),
  );

  await Promise.all(cleanups);

  // Delete Firebase Auth account last
  await adminAuth.deleteUser(uid);

  res.json({ ok: true });
});
