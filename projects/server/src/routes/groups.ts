import { Router } from "express";
import { authenticate, AuthenticatedRequest } from "../middleware/authenticate";
import { db } from "../firebase";
import { bracketsRouter } from "./brackets";
import { scoringRouter } from "./scoring";
import { propsRouter } from "./props";
import crypto from "crypto";

export const groupsRouter = Router();

groupsRouter.use(authenticate);

// GET /groups — list user's groups
groupsRouter.get("/", async (req, res) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;

  const snap = await db.ref(`userGroups/${userId}`).get();
  if (!snap.exists()) {
    res.json({ groups: [] });
    return;
  }

  const groupIds = Object.keys(snap.val());
  const groups = await Promise.all(
    groupIds.map(async (id) => {
      const g = await db.ref(`groups/${id}`).get();
      return g.val();
    })
  );

  res.json({ groups: groups.filter(Boolean) });
});

// POST /groups — create group
groupsRouter.post("/", async (req, res) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const { name, tournamentId } = req.body;

  if (!name || !tournamentId) {
    res.status(400).json({ error: "name and tournamentId are required" });
    return;
  }

  const id = `group_${db.ref("groups").push().key!}`;
  const inviteCode = crypto.randomBytes(4).toString("hex").toUpperCase();

  const group = {
    id,
    name,
    leaderId: userId,
    tournamentId,
    inviteCode,
    scoringMatrix: {},
    surePickConfig: {
      sureWinnersEnabled: false,
      sureLosersEnabled: false,
      sureWinnerCount: 0,
      sureLoserCount: 0,
      sureWinnerBonus: 0,
      sureWinnerPenalty: 0,
      sureLoserPenalty: 0,
      sureLoserBonus: 0,
    },
    repickConfig: { enabled: false, repickCount: 0 },
    maxBracketsPerUser: 1,
    enabledProps: [],
    propPointValues: {},
    createdAt: Date.now(),
  };

  await Promise.all([
    db.ref(`groups/${id}`).set(group),
    db.ref(`groupMembers/${id}/${userId}`).set(true),
    db.ref(`userGroups/${userId}/${id}`).set(true),
  ]);

  res.json({ group });
});

// GET /groups/:id — get group details
groupsRouter.get("/:id", async (req, res) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const { id } = req.params;

  const isMember = await db.ref(`groupMembers/${id}/${userId}`).get();
  if (!isMember.exists()) {
    res.status(403).json({ error: "Not a member of this group" });
    return;
  }

  const snap = await db.ref(`groups/${id}`).get();
  if (!snap.exists()) {
    res.status(404).json({ error: "Group not found" });
    return;
  }

  res.json({ group: snap.val() });
});

// PUT /groups/:id — update group settings (leader only)
groupsRouter.put("/:id", async (req, res) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const { id } = req.params;

  const snap = await db.ref(`groups/${id}`).get();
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

  await db.ref(`groups/${id}`).update(updates);
  const updated = await db.ref(`groups/${id}`).get();
  res.json({ group: updated.val() });
});

// POST /groups/join — join via invite code
groupsRouter.post("/join", async (req, res) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const { inviteCode } = req.body;

  if (!inviteCode) {
    res.status(400).json({ error: "inviteCode is required" });
    return;
  }

  const snap = await db.ref("groups").orderByChild("inviteCode").equalTo(inviteCode).get();
  if (!snap.exists()) {
    res.status(404).json({ error: "Invalid invite code" });
    return;
  }

  const [groupId, group] = Object.entries(snap.val())[0] as [string, any];

  await Promise.all([
    db.ref(`groupMembers/${groupId}/${userId}`).set(true),
    db.ref(`userGroups/${userId}/${groupId}`).set(true),
  ]);

  res.json({ group });
});

// GET /groups/:id/members — list members
groupsRouter.get("/:id/members", async (req, res) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const { id } = req.params;

  const isMember = await db.ref(`groupMembers/${id}/${userId}`).get();
  if (!isMember.exists()) {
    res.status(403).json({ error: "Not a member of this group" });
    return;
  }

  const snap = await db.ref(`groupMembers/${id}`).get();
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
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { bracketId } = req.body;

  if (!bracketId) {
    res.status(400).json({ error: "bracketId is required" });
    return;
  }

  // Verify membership
  const isMember = await db.ref(`groupMembers/${groupId}/${userId}`).get();
  if (!isMember.exists()) {
    res.status(403).json({ error: "Not a member of this group" });
    return;
  }

  // Verify bracket exists and belongs to user
  const bracketRef = db.ref(`brackets/${userId}/${bracketId}`);
  const bracketSnap = await bracketRef.get();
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
  const groupSnap = await db.ref(`groups/${groupId}`).get();
  const group = groupSnap.val();
  const maxBrackets = group.maxBracketsPerUser || 1;

  const existingSnap = await db.ref(`groupBrackets/${groupId}/${userId}`).get();
  const existingCount = existingSnap.exists() ? Object.keys(existingSnap.val()).length : 0;

  if (existingCount >= maxBrackets) {
    res.status(400).json({ error: `Maximum of ${maxBrackets} bracket(s) allowed` });
    return;
  }

  // Assign bracket to group
  await Promise.all([
    bracketRef.update({ groupId }),
    db.ref(`groupBrackets/${groupId}/${userId}/${bracketId}`).set(true),
  ]);

  const updated = await bracketRef.get();
  res.json({ bracket: updated.val() });
});

// POST /groups/:id/brackets/remove — unassign bracket from group
groupsRouter.post("/:id/brackets/remove", async (req, res) => {
  const { uid } = req as AuthenticatedRequest;
  const userId = `user_${uid}`;
  const groupId = req.params.id;
  const { bracketId } = req.body;

  if (!bracketId) {
    res.status(400).json({ error: "bracketId is required" });
    return;
  }

  const bracketRef = db.ref(`brackets/${userId}/${bracketId}`);
  const bracketSnap = await bracketRef.get();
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
    bracketRef.update({
      groupId: null,
      sureWinners: [],
      sureLosers: [],
      repicksUsed: 0,
      repicks: {},
    }),
    db.ref(`groupBrackets/${groupId}/${userId}/${bracketId}`).remove(),
    db.ref(`surePicks/${groupId}/${userId}/${bracketId}`).remove(),
    db.ref(`repicks/${groupId}/${userId}/${bracketId}`).remove(),
  ]);

  const updated = await bracketRef.get();
  res.json({ bracket: updated.val() });
});

// Mount sub-routes for group-specific resources
groupsRouter.use("/:id/bracket", bracketsRouter);
groupsRouter.use("/:id/score", scoringRouter);
groupsRouter.use("/:id/props", propsRouter);
