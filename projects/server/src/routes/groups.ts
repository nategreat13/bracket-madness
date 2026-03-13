import { Router } from "express";
import { authenticate, AuthenticatedRequest } from "../middleware/authenticate";
import { db, dbRef } from "../firebase";
import { bracketsRouter, allBracketsHandler } from "./brackets";
import { scoringRouter, leaderboardHandler, probabilitiesHandler } from "./scoring";
import { propsRouter } from "./props";
import crypto from "crypto";

export const groupsRouter = Router();

groupsRouter.use(authenticate);

// GET /groups — list user's groups
groupsRouter.get("/", async (req, res) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;

  const snap = await dbRef(`userGroups/${userId}`, testMode).get();
  if (!snap.exists()) {
    res.json({ groups: [] });
    return;
  }

  const groupIds = Object.keys(snap.val());
  const groups = await Promise.all(
    groupIds.map(async (id) => {
      const g = await dbRef(`groups/${id}`, testMode).get();
      return g.val();
    })
  );

  res.json({ groups: groups.filter(Boolean) });
});

// POST /groups — create group
groupsRouter.post("/", async (req, res) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const { name, tournamentId, inviteCode: customCode } = req.body;

  if (!name || !tournamentId) {
    res.status(400).json({ error: "name and tournamentId are required" });
    return;
  }

  let inviteCode: string;
  if (customCode) {
    const code = String(customCode).trim().toUpperCase();
    if (!/^[A-Z0-9]{4,10}$/.test(code)) {
      res.status(400).json({ error: "Invite code must be 4-10 alphanumeric characters" });
      return;
    }
    const existing = await dbRef("groups", testMode).orderByChild("inviteCode").equalTo(code).get();
    if (existing.exists()) {
      res.status(400).json({ error: "Invite code is already taken" });
      return;
    }
    inviteCode = code;
  } else {
    inviteCode = crypto.randomBytes(4).toString("hex").toUpperCase();
  }

  const id = `group_${db.ref("groups").push().key!}`;

  const group = {
    id,
    name,
    leaderId: userId,
    tournamentId,
    inviteCode,
    scoringMatrix: {},
    surePickConfig: {
      sureLosersEnabled: false,
      sureLoserCount: 0,
      sureLoserPenalty: 0,
    },
    repickConfig: { enabled: false, repickCount: 0 },
    maxBracketsPerUser: 1,
    enabledProps: [],
    propPointValues: {},
    createdAt: Date.now(),
  };

  await Promise.all([
    dbRef(`groups/${id}`, testMode).set(group),
    dbRef(`groupMembers/${id}/${userId}`, testMode).set(true),
    dbRef(`userGroups/${userId}/${id}`, testMode).set(true),
  ]);

  res.json({ group });
});

// GET /groups/:id — get group details
groupsRouter.get("/:id", async (req, res) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const { id } = req.params;

  const isMember = await dbRef(`groupMembers/${id}/${userId}`, testMode).get();
  if (!isMember.exists()) {
    res.status(403).json({ error: "Not a member of this group" });
    return;
  }

  const snap = await dbRef(`groups/${id}`, testMode).get();
  if (!snap.exists()) {
    res.status(404).json({ error: "Group not found" });
    return;
  }

  res.json({ group: snap.val() });
});

// PUT /groups/:id — update group settings (leader only)
groupsRouter.put("/:id", async (req, res) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const { id } = req.params;

  const snap = await dbRef(`groups/${id}`, testMode).get();
  if (!snap.exists()) {
    res.status(404).json({ error: "Group not found" });
    return;
  }

  const group = snap.val();
  if (group.leaderId !== userId) {
    res.status(403).json({ error: "Only the group leader can update settings" });
    return;
  }

  const allowed = [
    "name", "scoringMatrix", "surePickConfig", "repickConfig",
    "maxBracketsPerUser", "enabledProps", "propPointValues",
  ];
  const updates: Record<string, unknown> = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      updates[key] = req.body[key];
    }
  }

  await dbRef(`groups/${id}`, testMode).update(updates);
  const updated = await dbRef(`groups/${id}`, testMode).get();
  res.json({ group: updated.val() });
});

// POST /groups/join — join via invite code
groupsRouter.post("/join", async (req, res) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const { inviteCode } = req.body;

  if (!inviteCode) {
    res.status(400).json({ error: "inviteCode is required" });
    return;
  }

  const snap = await dbRef("groups", testMode).orderByChild("inviteCode").equalTo(inviteCode).get();
  if (!snap.exists()) {
    res.status(404).json({ error: "Invalid invite code" });
    return;
  }

  const [groupId, group] = Object.entries(snap.val())[0] as [string, any];

  await Promise.all([
    dbRef(`groupMembers/${groupId}/${userId}`, testMode).set(true),
    dbRef(`userGroups/${userId}/${groupId}`, testMode).set(true),
  ]);

  res.json({ group });
});

// GET /groups/:id/members — list members
groupsRouter.get("/:id/members", async (req, res) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const { id } = req.params;

  const isMember = await dbRef(`groupMembers/${id}/${userId}`, testMode).get();
  if (!isMember.exists()) {
    res.status(403).json({ error: "Not a member of this group" });
    return;
  }

  const snap = await dbRef(`groupMembers/${id}`, testMode).get();
  if (!snap.exists()) {
    res.json({ members: [] });
    return;
  }

  const memberIds = Object.keys(snap.val());
  const members = await Promise.all(
    memberIds.map(async (mId) => {
      const u = await db.ref(`users/${mId}`).get();
      return u.val();
    })
  );

  res.json({ members: members.filter(Boolean) });
});

// POST /groups/:id/brackets/add — assign bracket to group
groupsRouter.post("/:id/brackets/add", async (req, res) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { bracketId } = req.body;

  if (!bracketId) {
    res.status(400).json({ error: "bracketId is required" });
    return;
  }

  // Verify membership
  const isMember = await dbRef(`groupMembers/${groupId}/${userId}`, testMode).get();
  if (!isMember.exists()) {
    res.status(403).json({ error: "Not a member of this group" });
    return;
  }

  // Verify bracket exists and belongs to user
  const bracketRefNode = dbRef(`brackets/${userId}/${bracketId}`, testMode);
  const bracketSnap = await bracketRefNode.get();
  if (!bracketSnap.exists()) {
    res.status(404).json({ error: "Bracket not found" });
    return;
  }

  const bracket = bracketSnap.val();
  if (bracket.groupId) {
    res.status(400).json({ error: "Bracket is already assigned to a group" });
    return;
  }

  // Check maxBracketsPerUser limit
  const groupSnap = await dbRef(`groups/${groupId}`, testMode).get();
  const group = groupSnap.val();
  const maxBrackets = group.maxBracketsPerUser || 1;

  const existingSnap = await dbRef(`groupBrackets/${groupId}/${userId}`, testMode).get();
  const existingCount = existingSnap.exists() ? Object.keys(existingSnap.val()).length : 0;

  if (existingCount >= maxBrackets) {
    res.status(400).json({ error: `Maximum of ${maxBrackets} bracket(s) allowed` });
    return;
  }

  // Assign bracket to group
  await Promise.all([
    bracketRefNode.update({ groupId }),
    dbRef(`groupBrackets/${groupId}/${userId}/${bracketId}`, testMode).set(true),
  ]);

  const updated = await bracketRefNode.get();
  res.json({ bracket: updated.val() });
});

// POST /groups/:id/brackets/remove — unassign bracket from group
groupsRouter.post("/:id/brackets/remove", async (req, res) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { bracketId } = req.body;

  if (!bracketId) {
    res.status(400).json({ error: "bracketId is required" });
    return;
  }

  const bracketRefNode = dbRef(`brackets/${userId}/${bracketId}`, testMode);
  const bracketSnap = await bracketRefNode.get();
  if (!bracketSnap.exists()) {
    res.status(404).json({ error: "Bracket not found" });
    return;
  }

  const bracket = bracketSnap.val();
  if (bracket.groupId !== groupId) {
    res.status(400).json({ error: "Bracket is not assigned to this group" });
    return;
  }

  // Remove from group and clean up sure picks / repicks
  await Promise.all([
    bracketRefNode.update({
      groupId: null,
      sureLosers: [],
      repicksUsed: 0,
      repicks: {},
    }),
    dbRef(`groupBrackets/${groupId}/${userId}/${bracketId}`, testMode).remove(),
    dbRef(`surePicks/${groupId}/${userId}/${bracketId}`, testMode).remove(),
    dbRef(`repicks/${groupId}/${userId}/${bracketId}`, testMode).remove(),
  ]);

  const updated = await bracketRefNode.get();
  res.json({ bracket: updated.val() });
});

// POST /groups/:id/leave — leave group (non-leaders only)
groupsRouter.post("/:id/leave", async (req, res) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;

  const groupSnap = await dbRef(`groups/${groupId}`, testMode).get();
  if (!groupSnap.exists()) {
    res.status(404).json({ error: "Group not found" });
    return;
  }

  const group = groupSnap.val();
  if (group.leaderId === userId) {
    res.status(400).json({ error: "Leader cannot leave" });
    return;
  }

  const isMember = await dbRef(`groupMembers/${groupId}/${userId}`, testMode).get();
  if (!isMember.exists()) {
    res.status(400).json({ error: "Not a member of this group" });
    return;
  }

  // Clean up any brackets assigned to this group
  const userBracketsSnap = await dbRef(`groupBrackets/${groupId}/${userId}`, testMode).get();
  const bracketCleanups: Promise<void>[] = [];
  if (userBracketsSnap.exists()) {
    for (const bracketId of Object.keys(userBracketsSnap.val())) {
      bracketCleanups.push(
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

  await Promise.all([
    ...bracketCleanups,
    dbRef(`groupBrackets/${groupId}/${userId}`, testMode).remove(),
    dbRef(`groupMembers/${groupId}/${userId}`, testMode).remove(),
    dbRef(`userGroups/${userId}/${groupId}`, testMode).remove(),
  ]);

  res.json({ ok: true });
});

// DELETE /groups/:id — delete group (leader only)
groupsRouter.delete("/:id", async (req, res) => {
  const { uid, testMode } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;

  const groupSnap = await dbRef(`groups/${groupId}`, testMode).get();
  if (!groupSnap.exists()) {
    res.status(404).json({ error: "Group not found" });
    return;
  }

  const group = groupSnap.val();
  if (group.leaderId !== userId) {
    res.status(403).json({ error: "Only the group leader can delete the group" });
    return;
  }

  // Clean up all members' brackets
  const membersSnap = await dbRef(`groupMembers/${groupId}`, testMode).get();
  const memberIds = membersSnap.exists() ? Object.keys(membersSnap.val()) : [];

  const cleanups: Promise<void>[] = [];

  for (const memberId of memberIds) {
    const userBracketsSnap = await dbRef(`groupBrackets/${groupId}/${memberId}`, testMode).get();
    if (userBracketsSnap.exists()) {
      for (const bracketId of Object.keys(userBracketsSnap.val())) {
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

  await Promise.all(cleanups);

  // Remove group-level subtrees
  await Promise.all([
    dbRef(`groupMembers/${groupId}`, testMode).remove(),
    dbRef(`groupBrackets/${groupId}`, testMode).remove(),
    dbRef(`scores/${groupId}`, testMode).remove(),
    dbRef(`propBets/${groupId}`, testMode).remove(),
    dbRef(`propPicks/${groupId}`, testMode).remove(),
    dbRef(`groups/${groupId}`, testMode).remove(),
  ]);

  res.json({ ok: true });
});

// Mount sub-routes for group-specific resources
groupsRouter.use("/:id/bracket", bracketsRouter);
groupsRouter.use("/:id/score", scoringRouter);
groupsRouter.use("/:id/props", propsRouter);
groupsRouter.get("/:id/leaderboard", leaderboardHandler);
groupsRouter.post("/:id/probabilities", probabilitiesHandler);
groupsRouter.get("/:id/brackets", allBracketsHandler);
