/**
 * Time Machine: Tournament Testing System
 *
 * Replays a completed tournament through time, writing time-filtered state
 * to Firebase so the app auto-updates via its existing onValue() listeners.
 *
 * Usage: npx tsx src/scripts/time-machine.ts [season]
 *   Default season: 2024
 */
import dotenv from "dotenv";
dotenv.config({ path: ".secret.local" });
process.env.GOOGLE_APPLICATION_CREDENTIALS = "./service-account.json";

import { initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import * as fs from "fs";
import * as path from "path";
import * as readline from "readline";

import {
  calculateBracketScore,
  calculateSurePickScore,
  calculateTotalScore,
  effectivePicks,
} from "@madness/shared";
import type { Round, GameStatus } from "@madness/shared";

initializeApp({
  databaseURL: "https://madness-f6029-default-rtdb.firebaseio.com",
});

const db = getDatabase();

// ── Constants ──────────────────────────────────────────────────────────

const BDL_API_KEY = "d48dff07-3463-4940-9622-55616adbc746";
const BDL_BASE = "https://api.balldontlie.io/ncaab/v1";

const ROUND_MAP: Record<number, Round> = {
  1: "R64", 2: "R32", 3: "S16", 4: "E8", 5: "F4", 6: "CHAMPIONSHIP",
};

const ROUND_ORDER: Round[] = ["R64", "R32", "S16", "E8", "F4", "CHAMPIONSHIP"];

const PREV_ROUND: Partial<Record<Round, Round>> = {
  R32: "R64", S16: "R32", E8: "S16", F4: "E8", CHAMPIONSHIP: "F4",
};

const GAME_DURATION_MS = 2 * 60 * 60 * 1000; // 2 hours

// ── BDL Types ──────────────────────────────────────────────────────────

interface BdlTeam {
  id: number;
  name: string;
  full_name: string;
  college: string;
  abbreviation: string;
  seed: string;
  score: number | null;
  winner: boolean | null;
}

interface BdlGame {
  game_id: number;
  season: number;
  round: number;
  bracket_location: number;
  date: string;
  location: string;
  status: string;
  status_detail: string;
  home_team: BdlTeam;
  away_team: BdlTeam;
}

// Preserves real results for replay
interface CompleteGame {
  id: string;
  bdlGameId: number;
  round: Round;
  region: string;
  gameIndex: number;
  date: string;
  location: string;
  topTeamId: string;
  bottomTeamId: string;
  winnerId: string;
  topScore: number;
  bottomScore: number;
  slotStart: Date;
}

// ── Region Helpers (mirrors seed-tournament.ts) ────────────────────────

function getRegionForLocation(round: number, bracketLocation: number): string {
  if (round === 1) {
    if (bracketLocation <= 8) return "region_0";
    if (bracketLocation <= 16) return "region_1";
    if (bracketLocation <= 24) return "region_2";
    return "region_3";
  }
  if (round === 2) {
    if (bracketLocation <= 4) return "region_0";
    if (bracketLocation <= 8) return "region_1";
    if (bracketLocation <= 12) return "region_2";
    return "region_3";
  }
  if (round === 3) {
    if (bracketLocation <= 2) return "region_0";
    if (bracketLocation <= 4) return "region_1";
    if (bracketLocation <= 6) return "region_2";
    return "region_3";
  }
  if (round === 4) {
    if (bracketLocation <= 1) return "region_0";
    if (bracketLocation <= 2) return "region_1";
    if (bracketLocation <= 3) return "region_2";
    return "region_3";
  }
  if (round === 5 || round === 6) return "Final Four";
  return "playin";
}

function resolveRegionNames(games: BdlGame[]): Record<string, string> {
  const regionNames: Record<string, string> = {};
  const r64Games = games.filter((g) => g.round === 1);
  for (const g of r64Games) {
    const region = getRegionForLocation(g.round, g.bracket_location);
    if (g.home_team.seed === "1" && !regionNames[region]) {
      regionNames[region] = g.home_team.college;
    }
  }
  const fallbacks = ["East", "West", "South", "Midwest"];
  for (let i = 0; i < 4; i++) {
    const key = `region_${i}`;
    if (!regionNames[key]) regionNames[key] = fallbacks[i];
  }
  regionNames["Final Four"] = "Final Four";
  return regionNames;
}

// ── Cache & API ────────────────────────────────────────────────────────

const CACHE_DIR = path.join(__dirname, "../../.cache");

async function fetchAndCacheBracket(season: number): Promise<BdlGame[]> {
  const cacheFile = path.join(CACHE_DIR, `bdl-bracket-${season}.json`);

  if (fs.existsSync(cacheFile)) {
    console.log(`Loading cached bracket from ${cacheFile}`);
    return JSON.parse(fs.readFileSync(cacheFile, "utf-8"));
  }

  console.log(`Fetching bracket for season ${season} from BDL API...`);
  const res = await fetch(`${BDL_BASE}/bracket?season=${season}&per_page=100`, {
    headers: { Authorization: BDL_API_KEY },
  });
  if (!res.ok) throw new Error(`API error: ${res.status} ${res.statusText}`);
  const json = await res.json();
  const data = json.data as BdlGame[];

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(cacheFile, JSON.stringify(data, null, 2));
  console.log(`Cached ${data.length} games to ${cacheFile}`);

  return data;
}

// ── Feeder Map (mirrors what-if.ts:buildFeederMap) ─────────────────────

function buildFeederMap(
  games: Record<string, CompleteGame>
): Record<string, { topFeederGameId: string | null; bottomFeederGameId: string | null }> {
  const feederMap: Record<string, { topFeederGameId: string | null; bottomFeederGameId: string | null }> = {};
  const indexLookup: Record<string, string> = {};

  for (const game of Object.values(games)) {
    indexLookup[`${game.round}_${game.gameIndex}`] = game.id;
  }

  const byRound: Record<string, CompleteGame[]> = {};
  for (const r of ROUND_ORDER) byRound[r] = [];
  for (const game of Object.values(games)) {
    if (byRound[game.round]) byRound[game.round].push(game);
  }

  for (const round of ROUND_ORDER) {
    const prev = PREV_ROUND[round];
    for (const game of byRound[round]) {
      if (!prev) {
        feederMap[game.id] = { topFeederGameId: null, bottomFeederGameId: null };
      } else {
        const topIdx = game.gameIndex * 2 - 1;
        const bottomIdx = game.gameIndex * 2;
        feederMap[game.id] = {
          topFeederGameId: indexLookup[`${prev}_${topIdx}`] ?? null,
          bottomFeederGameId: indexLookup[`${prev}_${bottomIdx}`] ?? null,
        };
      }
    }
  }

  return feederMap;
}

// ── Time Slot Assignment ───────────────────────────────────────────────

// Slot start times [hour, minute] per games-per-day
const SLOT_PATTERNS: [number, number][][] = [
  /* fallback */
];

function getSlotPattern(count: number): [number, number][] {
  if (count >= 12) return [[12, 0], [14, 30], [17, 0], [19, 30]];
  if (count >= 5)  return [[12, 0], [14, 30], [17, 0], [19, 30]];
  if (count >= 3)  return [[17, 0], [19, 30]];
  if (count === 2) return [[17, 0], [19, 30]];
  return [[18, 0]];
}

function assignTimeSlots(games: Record<string, CompleteGame>) {
  const byDate: Record<string, CompleteGame[]> = {};
  for (const g of Object.values(games)) {
    if (!byDate[g.date]) byDate[g.date] = [];
    byDate[g.date].push(g);
  }

  for (const dayGames of Object.values(byDate)) {
    dayGames.sort((a, b) => a.gameIndex - b.gameIndex);
    const pattern = getSlotPattern(dayGames.length);
    const gamesPerSlot = Math.ceil(dayGames.length / pattern.length);

    for (let i = 0; i < dayGames.length; i++) {
      const slotIdx = Math.min(Math.floor(i / gamesPerSlot), pattern.length - 1);
      const [hour, minute] = pattern[slotIdx];
      dayGames[i].slotStart = new Date(
        `${dayGames[i].date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`
      );
    }
  }
}

// ── Tournament Building ────────────────────────────────────────────────

interface FullTournamentData {
  season: number;
  teams: Record<string, any>;
  completeGames: Record<string, CompleteGame>;
  regionNames: Record<string, string>;
  feederMap: Record<string, { topFeederGameId: string | null; bottomFeederGameId: string | null }>;
  gameDates: string[];
  gamesByDate: Record<string, CompleteGame[]>;
}

function buildTournamentData(bdlGames: BdlGame[], season: number): FullTournamentData {
  const mainGames = bdlGames.filter((g) => g.round >= 1 && g.round <= 6);
  const regionNames = resolveRegionNames(mainGames);

  // Build teams
  const teams: Record<string, any> = {};
  for (const g of mainGames) {
    for (const t of [g.home_team, g.away_team]) {
      const teamId = `team_${t.id}`;
      if (!teams[teamId]) {
        teams[teamId] = {
          id: teamId,
          bdlId: t.id,
          name: t.college,
          fullName: t.full_name,
          abbreviation: t.abbreviation,
          seed: parseInt(t.seed, 10) || 0,
          region: "",
        };
      }
    }
  }

  // Assign regions from R64
  for (const g of mainGames.filter((g) => g.round === 1)) {
    const region = getRegionForLocation(g.round, g.bracket_location);
    const regionName = regionNames[region] || region;
    for (const t of [g.home_team, g.away_team]) {
      if (teams[`team_${t.id}`]) teams[`team_${t.id}`].region = regionName;
    }
  }

  // Build complete games
  const completeGames: Record<string, CompleteGame> = {};
  for (const g of mainGames) {
    const round = ROUND_MAP[g.round];
    if (!round) continue;

    const gameId = `game_${g.game_id}`;
    const region = getRegionForLocation(g.round, g.bracket_location);
    const regionName = regionNames[region] || region;
    const homeTeamId = `team_${g.home_team.id}`;
    const awayTeamId = `team_${g.away_team.id}`;

    let winnerId = "";
    if (g.home_team.winner === true) winnerId = homeTeamId;
    else if (g.away_team.winner === true) winnerId = awayTeamId;

    completeGames[gameId] = {
      id: gameId,
      bdlGameId: g.game_id,
      round,
      region: regionName,
      gameIndex: g.bracket_location,
      date: g.date.slice(0, 10),
      location: g.location,
      topTeamId: homeTeamId,
      bottomTeamId: awayTeamId,
      winnerId,
      topScore: g.home_team.score ?? 0,
      bottomScore: g.away_team.score ?? 0,
      slotStart: new Date(), // assigned below
    };
  }

  assignTimeSlots(completeGames);
  const feederMap = buildFeederMap(completeGames);

  const dateSet = new Set<string>();
  for (const g of Object.values(completeGames)) dateSet.add(g.date);
  const gameDates = [...dateSet].sort();

  const gamesByDate: Record<string, CompleteGame[]> = {};
  for (const d of gameDates) gamesByDate[d] = [];
  for (const g of Object.values(completeGames)) gamesByDate[g.date].push(g);
  for (const d of gameDates) {
    gamesByDate[d].sort((a, b) => a.slotStart.getTime() - b.slotStart.getTime() || a.gameIndex - b.gameIndex);
  }

  return { season, teams, completeGames, regionNames, feederMap, gameDates, gamesByDate };
}

// ── State Computation ──────────────────────────────────────────────────

/**
 * Maps elapsed real time within a 2-hour window to college basketball game clock.
 * 120 real minutes → two 20-minute halves + halftime:
 *   0-50 min  → 1st Half (clock: 20:00 → 0:00)
 *   50-60 min → Halftime
 *   60-110 min → 2nd Half (clock: 20:00 → 0:00)
 *   110-120 min → Final
 */
function computeStatusDetail(elapsedMs: number): string {
  const elapsedMin = elapsedMs / 60000;

  if (elapsedMin < 50) {
    const remaining = 20 * (1 - elapsedMin / 50);
    const mins = Math.floor(remaining);
    const secs = Math.floor((remaining - mins) * 60);
    return `1st Half ${mins}:${String(secs).padStart(2, "0")}`;
  }
  if (elapsedMin < 60) {
    return "Halftime";
  }
  if (elapsedMin < 110) {
    const secondHalfElapsed = elapsedMin - 60;
    const remaining = 20 * (1 - secondHalfElapsed / 50);
    const mins = Math.floor(remaining);
    const secs = Math.floor((remaining - mins) * 60);
    return `2nd Half ${mins}:${String(secs).padStart(2, "0")}`;
  }
  return "Final";
}

function interpolateScore(finalScore: number, elapsedMs: number): number {
  const fraction = Math.min(elapsedMs / GAME_DURATION_MS, 1);
  return Math.round(finalScore * fraction);
}

interface SimulatedState {
  games: Record<string, any>;
  teams: Record<string, any>;
  status: "pre" | "active" | "complete";
}

function computeStateAtTime(T: Date, data: FullTournamentData): SimulatedState {
  const tDate = formatDate(T);
  const tMs = T.getTime();
  const simGames: Record<string, any> = {};

  for (const round of ROUND_ORDER) {
    const roundGames = Object.values(data.completeGames)
      .filter((g) => g.round === round)
      .sort((a, b) => a.gameIndex - b.gameIndex);

    for (const cg of roundGames) {
      const slotStart = cg.slotStart.getTime();
      const slotEnd = slotStart + GAME_DURATION_MS;

      let status: GameStatus;
      let winnerId: string | null = null;
      let topScore: number | null = null;
      let bottomScore: number | null = null;
      let statusDetail = "";

      if (cg.date < tDate) {
        status = "post";
        winnerId = cg.winnerId;
        topScore = cg.topScore;
        bottomScore = cg.bottomScore;
        statusDetail = "Final";
      } else if (cg.date > tDate) {
        status = "pre";
        statusDetail = cg.date;
      } else {
        // Same day — check time slot
        if (tMs < slotStart) {
          status = "pre";
          const h = cg.slotStart.getHours();
          const m = cg.slotStart.getMinutes();
          statusDetail = `${h}:${String(m).padStart(2, "0")} ET`;
        } else if (tMs >= slotEnd) {
          status = "post";
          winnerId = cg.winnerId;
          topScore = cg.topScore;
          bottomScore = cg.bottomScore;
          statusDetail = "Final";
        } else {
          status = "in";
          const elapsed = tMs - slotStart;
          topScore = interpolateScore(cg.topScore, elapsed);
          bottomScore = interpolateScore(cg.bottomScore, elapsed);
          statusDetail = computeStatusDetail(elapsed);
        }
      }

      // Resolve teams for R32+ from feeder winners
      let topTeamId: string | null = cg.topTeamId;
      let bottomTeamId: string | null = cg.bottomTeamId;
      const prev = PREV_ROUND[round];

      if (prev) {
        const feeders = data.feederMap[cg.id];
        topTeamId = null;
        bottomTeamId = null;

        if (feeders?.topFeederGameId) {
          const feeder = simGames[feeders.topFeederGameId];
          if (feeder?.status === "post") topTeamId = feeder.winnerId;
        }
        if (feeders?.bottomFeederGameId) {
          const feeder = simGames[feeders.bottomFeederGameId];
          if (feeder?.status === "post") bottomTeamId = feeder.winnerId;
        }

        // Can't play if teams aren't known yet
        if (!topTeamId || !bottomTeamId) {
          status = "pre";
          winnerId = null;
          topScore = null;
          bottomScore = null;
          statusDetail = "";
        }
      }

      simGames[cg.id] = {
        id: cg.id,
        bdlGameId: cg.bdlGameId,
        round: cg.round,
        region: cg.region,
        topTeamId,
        bottomTeamId,
        winnerId,
        topScore,
        bottomScore,
        gameIndex: cg.gameIndex,
        date: cg.date,
        location: cg.location,
        status,
        statusDetail,
      };
    }
  }

  const gameList = Object.values(simGames);
  const allPre = gameList.every((g: any) => g.status === "pre");
  const allPost = gameList.every((g: any) => g.status === "post");
  const tournamentStatus = allPost ? "complete" : allPre ? "pre" : "active";

  return { games: simGames, teams: data.teams, status: tournamentStatus };
}

// ── Date Helpers ───────────────────────────────────────────────────────

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatTime(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatDateTime(d: Date): string {
  return `${formatDate(d)} ${formatTime(d)}`;
}

function parseDateTime(input: string): Date | null {
  const parts = input.trim().split(/\s+/);
  const dateStr = parts[0];
  const timeStr = parts[1] || "00:00";
  const [hStr, mStr] = timeStr.split(":");
  const [yStr, moStr, dStr] = dateStr.split("-");
  const d = new Date(
    parseInt(yStr), parseInt(moStr) - 1, parseInt(dStr),
    parseInt(hStr), parseInt(mStr || "0")
  );
  return isNaN(d.getTime()) ? null : d;
}

// ── Firebase Write ─────────────────────────────────────────────────────

async function writeToFirebase(
  season: number,
  state: SimulatedState,
  regionNames: Record<string, string>
) {
  const tournament = {
    id: `tournament_${season}`,
    year: season,
    status: state.status,
    teams: state.teams,
    games: state.games,
    regionNames,
  };
  await db.ref(`test/tournaments/tournament_${season}`).set(tournament);
}

// ── Test Data Seeding ──────────────────────────────────────────────────

const SEED_PATHS = [
  "groups", "groupMembers", "userGroups", "groupBrackets",
  "brackets", "scores", "surePicks", "repicks", "propBets", "propPicks",
];

async function seedTestData(season: number) {
  const tournamentId = `tournament_${season}`;
  console.log(`\n  Seeding test data for ${tournamentId}...`);

  // Find groups matching this tournament
  const groupsSnap = await db.ref("groups").get();
  if (!groupsSnap.exists()) {
    console.log("  No groups found in production");
    return;
  }

  const allGroups = groupsSnap.val() as Record<string, any>;
  const matchingGroupIds = Object.keys(allGroups).filter(
    (id) => allGroups[id].tournamentId === tournamentId
  );

  if (matchingGroupIds.length === 0) {
    console.log(`  No groups found for ${tournamentId}`);
    return;
  }

  console.log(`  Found ${matchingGroupIds.length} group(s) for ${tournamentId}`);

  // Copy groups
  for (const groupId of matchingGroupIds) {
    await db.ref(`test/groups/${groupId}`).set(allGroups[groupId]);
  }

  // Copy groupMembers, groupBrackets, scores, propBets for matching groups
  for (const path of ["groupMembers", "groupBrackets", "scores", "propBets"]) {
    for (const groupId of matchingGroupIds) {
      const snap = await db.ref(`${path}/${groupId}`).get();
      if (snap.exists()) {
        await db.ref(`test/${path}/${groupId}`).set(snap.val());
      }
    }
  }

  // Find all member userIds from groupMembers
  const userIds = new Set<string>();
  for (const groupId of matchingGroupIds) {
    const snap = await db.ref(`groupMembers/${groupId}`).get();
    if (snap.exists()) {
      for (const userId of Object.keys(snap.val())) {
        userIds.add(userId);
      }
    }
  }

  console.log(`  Found ${userIds.size} user(s) across groups`);

  // Copy userGroups (only entries for matching groups)
  for (const userId of userIds) {
    const snap = await db.ref(`userGroups/${userId}`).get();
    if (snap.exists()) {
      const entries = snap.val() as Record<string, boolean>;
      const filtered: Record<string, boolean> = {};
      for (const groupId of matchingGroupIds) {
        if (entries[groupId]) filtered[groupId] = true;
      }
      if (Object.keys(filtered).length > 0) {
        await db.ref(`test/userGroups/${userId}`).set(filtered);
      }
    }
  }

  // Copy brackets for all member users
  let bracketCount = 0;
  for (const userId of userIds) {
    const snap = await db.ref(`brackets/${userId}`).get();
    if (snap.exists()) {
      await db.ref(`test/brackets/${userId}`).set(snap.val());
      bracketCount += Object.keys(snap.val()).length;
    }
  }

  // Copy surePicks, repicks, propPicks for matching groups
  for (const path of ["surePicks", "repicks", "propPicks"]) {
    for (const groupId of matchingGroupIds) {
      const snap = await db.ref(`${path}/${groupId}`).get();
      if (snap.exists()) {
        await db.ref(`test/${path}/${groupId}`).set(snap.val());
      }
    }
  }

  console.log(`  Seeded test data: ${matchingGroupIds.length} groups, ${bracketCount} brackets, ${userIds.size} users`);
}

// ── Score Recalculation ────────────────────────────────────────────────

async function recalculateScores(season: number) {
  const tournamentId = `tournament_${season}`;

  const tournamentSnap = await db.ref(`test/tournaments/${tournamentId}`).get();
  if (!tournamentSnap.exists()) {
    console.log("  Tournament not found in Firebase");
    return;
  }
  const tournament = tournamentSnap.val();

  const groupsSnap = await db.ref("test/groups").get();
  if (!groupsSnap.exists()) {
    console.log("  No groups found in test environment");
    return;
  }

  const allGroups = groupsSnap.val();
  let groupCount = 0;
  let bracketCount = 0;

  for (const [groupId, group] of Object.entries(allGroups) as [string, any][]) {
    if (group.tournamentId !== tournamentId) continue;
    groupCount++;

    const indexSnap = await db.ref(`test/groupBrackets/${groupId}`).get();
    if (!indexSnap.exists()) continue;

    const allUsers = indexSnap.val();
    const updates: Record<string, unknown> = {};

    for (const [userId, userBracketIds] of Object.entries(allUsers) as [string, any][]) {
      for (const bracketId of Object.keys(userBracketIds)) {
        const bracketSnap = await db.ref(`test/brackets/${userId}/${bracketId}`).get();
        if (!bracketSnap.exists()) continue;
        const bracket = bracketSnap.val();

        const picks = effectivePicks(bracket);
        const bracketScore = calculateBracketScore(
          picks, tournament.games, tournament.teams, group.scoringMatrix
        );
        const surePickScore = calculateSurePickScore(
          bracket.sureWinners || [], bracket.sureLosers || [],
          tournament.games, group.surePickConfig
        );
        const total = calculateTotalScore(bracketScore, surePickScore, 0);

        updates[bracketId] = {
          userId,
          bracketName: bracket.name || "Bracket",
          ...total,
        };
        bracketCount++;
      }
    }

    await db.ref(`test/scores/${groupId}`).set(updates);
    console.log(`  Group "${group.name}": ${Object.keys(updates).length} brackets scored`);
  }

  console.log(`  Scored ${bracketCount} brackets across ${groupCount} groups`);
}

// ── Scenario Presets ───────────────────────────────────────────────────

const SCENARIO_NAMES = [
  "pre", "r64-early", "r64-mid", "r64-done", "r32-done",
  "s16-mid", "s16-done", "e8-done", "f4-done", "final-live", "complete",
] as const;

const SCENARIO_DESCRIPTIONS: Record<string, string> = {
  "pre":        "Before first game — bracket filling, edit mode",
  "r64-early":  "First R64 games live — live scores, locked mode",
  "r64-mid":    "Half R64 done — mix of live/final/upcoming",
  "r64-done":   "All R64 complete — correct/incorrect indicators, R32 teams",
  "r32-done":   "All R32 complete — repick window open!",
  "s16-mid":    "S16 in progress — repick closed, live S16",
  "s16-done":   "S16 complete — E8 teams populated",
  "e8-done":    "E8 complete — what-if with 3 games left",
  "f4-done":    "F4 complete — what-if with 1 game left",
  "final-live": "Championship in progress — live final",
  "complete":   "All games done — final standings",
};

function getRoundDates(data: FullTournamentData): Record<string, string[]> {
  const roundDates: Record<string, string[]> = {};
  for (const g of Object.values(data.completeGames)) {
    if (!roundDates[g.round]) roundDates[g.round] = [];
    if (!roundDates[g.round].includes(g.date)) roundDates[g.round].push(g.date);
  }
  for (const r of Object.keys(roundDates)) roundDates[r].sort();
  return roundDates;
}

function getScenarioTime(name: string, data: FullTournamentData): Date | null {
  const rd = getRoundDates(data);
  const firstDate = data.gameDates[0];

  switch (name) {
    case "pre": {
      const d = new Date(`${firstDate}T10:00:00`);
      d.setDate(d.getDate() - 1);
      return d;
    }
    case "r64-early":
      return rd.R64?.[0] ? new Date(`${rd.R64[0]}T12:30:00`) : null;
    case "r64-mid":
      return rd.R64?.[0] ? new Date(`${rd.R64[0]}T20:00:00`) : null;
    case "r64-done": {
      const d = rd.R64?.[rd.R64.length - 1];
      return d ? new Date(`${d}T23:00:00`) : null;
    }
    case "r32-done": {
      const d = rd.R32?.[rd.R32.length - 1];
      return d ? new Date(`${d}T23:00:00`) : null;
    }
    case "s16-mid":
      return rd.S16?.[0] ? new Date(`${rd.S16[0]}T18:30:00`) : null;
    case "s16-done": {
      const d = rd.S16?.[rd.S16.length - 1];
      return d ? new Date(`${d}T23:00:00`) : null;
    }
    case "e8-done": {
      const d = rd.E8?.[rd.E8.length - 1];
      return d ? new Date(`${d}T23:00:00`) : null;
    }
    case "f4-done": {
      const d = rd.F4?.[rd.F4.length - 1];
      return d ? new Date(`${d}T23:00:00`) : null;
    }
    case "final-live":
      return rd.CHAMPIONSHIP?.[0] ? new Date(`${rd.CHAMPIONSHIP[0]}T19:00:00`) : null;
    case "complete": {
      const d = rd.CHAMPIONSHIP?.[rd.CHAMPIONSHIP.length - 1];
      return d ? new Date(`${d}T23:00:00`) : null;
    }
    default:
      return null;
  }
}

// ── CLI Display ────────────────────────────────────────────────────────

function teamLabel(teams: Record<string, any>, teamId: string | null): string {
  if (!teamId) return "TBD";
  const t = teams[teamId];
  return t ? `#${t.seed} ${t.name}` : "TBD";
}

function displayStatus(T: Date, state: SimulatedState, data: FullTournamentData) {
  const games = Object.values(state.games) as any[];
  const postGames = games.filter((g) => g.status === "post");
  const liveGames = games.filter((g) => g.status === "in");
  const preGames = games.filter((g) => g.status === "pre");
  const tDate = formatDate(T);
  const todaysGames = games.filter((g) => g.date === tDate);

  console.log("");
  console.log(`\x1b[1m🏀 Time Machine — ${data.season} Tournament\x1b[0m`);
  console.log("━".repeat(40));
  console.log(`⏰ Simulated: ${formatDateTime(T)}`);
  console.log(`📊 Status: ${state.status.toUpperCase()}`);
  console.log(`🎯 Games: ${postGames.length}/${games.length} complete, ${liveGames.length} live, ${preGames.length} upcoming`);

  if (todaysGames.length > 0) {
    const todaysRounds = [...new Set(todaysGames.map((g) => g.round))];
    console.log(`📅 Today: ${todaysRounds.join(", ")} (${todaysGames.length} games)`);
  }

  if (liveGames.length > 0) {
    console.log("\n\x1b[31m🔴 LIVE:\x1b[0m");
    for (const g of liveGames) {
      console.log(`  ${teamLabel(data.teams, g.topTeamId)} ${g.topScore} - ${teamLabel(data.teams, g.bottomTeamId)} ${g.bottomScore} (${g.statusDetail})`);
    }
  }

  const completedToday = todaysGames.filter((g) => g.status === "post");
  if (completedToday.length > 0) {
    console.log("\n✅ COMPLETED TODAY:");
    for (const g of completedToday.slice(-4)) {
      console.log(`  ${teamLabel(data.teams, g.topTeamId)} ${g.topScore} - ${teamLabel(data.teams, g.bottomTeamId)} ${g.bottomScore} (${g.statusDetail})`);
    }
    if (completedToday.length > 4) {
      console.log(`  ... and ${completedToday.length - 4} more`);
    }
  }

  const upcomingToday = todaysGames.filter((g) => g.status === "pre");
  if (upcomingToday.length > 0) {
    console.log(`\n⏳ UPCOMING TODAY: ${upcomingToday.length} games`);
    for (const g of upcomingToday.slice(0, 4)) {
      console.log(`  ${teamLabel(data.teams, g.topTeamId)} vs ${teamLabel(data.teams, g.bottomTeamId)} (${g.statusDetail})`);
    }
    if (upcomingToday.length > 4) {
      console.log(`  ... and ${upcomingToday.length - 4} more`);
    }
  }

  // Testability hints
  const hints: string[] = [];
  if (state.status === "pre") hints.push("Bracket filling, edit mode");
  if (liveGames.length > 0) hints.push("Live scores, locked mode");
  if (postGames.length > 0 && preGames.length > 0) hints.push("Correct/incorrect indicators");
  if (state.status === "complete") hints.push("Final standings");
  if (hints.length > 0) console.log(`\n💡 Testable: ${hints.join(", ")}`);

  console.log("");
}

function displayGames(state: SimulatedState, data: FullTournamentData, filter?: string) {
  let games = Object.values(state.games) as any[];

  if (filter) {
    const f = filter.toUpperCase();
    if (f === "TODAY") {
      const tDate = Object.values(state.games).find((g: any) => g.status === "in")?.date
        ?? Object.values(state.games).find((g: any) => g.status === "pre")?.date;
      // Can't determine "today" without current time, show all non-post
      console.log("  Use 'status' to see today's games");
      return;
    }
    games = games.filter((g) => g.round === f);
    if (games.length === 0) {
      console.log(`  No games for round "${f}". Rounds: ${ROUND_ORDER.join(", ")}`);
      return;
    }
  }

  games.sort((a, b) => {
    const ri = ROUND_ORDER.indexOf(a.round) - ROUND_ORDER.indexOf(b.round);
    return ri !== 0 ? ri : a.gameIndex - b.gameIndex;
  });

  let currentRound = "";
  for (const g of games) {
    if (g.round !== currentRound) {
      currentRound = g.round;
      const roundGames = games.filter((x) => x.round === currentRound);
      const done = roundGames.filter((x) => x.status === "post").length;
      console.log(`\n  ${currentRound} (${done}/${roundGames.length} complete):`);
    }

    const icon = g.status === "post" ? "✅" : g.status === "in" ? "🔴" : "⬜";
    const top = teamLabel(data.teams, g.topTeamId);
    const bot = teamLabel(data.teams, g.bottomTeamId);

    if (g.status === "post" || g.status === "in") {
      console.log(`    ${icon} ${top} ${g.topScore} - ${bot} ${g.bottomScore} (${g.statusDetail})`);
    } else {
      console.log(`    ${icon} ${top} vs ${bot}`);
    }
  }
  console.log("");
}

function displayHelp() {
  console.log(`
  \x1b[1mCommands:\x1b[0m
    goto YYYY-MM-DD [HH:MM]  Jump to specific date/time
    next day    / nd          Advance to next day with games
    next hour   / nh          Advance 1 hour
    next game   / ng          Advance to next game state change
    finish round / fr         Complete all games in current round
    finish day  / fd          Complete all today's games
    scenario <name>           Jump to preset scenario
    status      / s           Show current state summary
    games [round]             List games (optionally filter by round)
    score                     Recalculate scores for all groups
    seed                      Re-seed test data from production
    reset                     Return to pre-tournament
    help                      Show this help
    quit                      Exit

  \x1b[1mScenarios:\x1b[0m`);
  for (const name of SCENARIO_NAMES) {
    console.log(`    ${name.padEnd(14)} ${SCENARIO_DESCRIPTIONS[name]}`);
  }
  console.log("");
}

// ── CLI Main Loop ──────────────────────────────────────────────────────

async function main() {
  const season = parseInt(process.argv[2] || "2024", 10);

  const bdlGames = await fetchAndCacheBracket(season);
  const mainCount = bdlGames.filter((g) => g.round >= 1 && g.round <= 6).length;
  console.log(`Loaded ${bdlGames.length} games (${mainCount} main bracket) for season ${season}`);

  const data = buildTournamentData(bdlGames, season);
  console.log(`Built tournament: ${Object.keys(data.teams).length} teams, ${Object.keys(data.completeGames).length} games`);
  console.log(`Game dates: ${data.gameDates.join(", ")}`);

  // Seed test data from production
  await seedTestData(season);

  let currentTime = getScenarioTime("pre", data)!;
  let state = computeStateAtTime(currentTime, data);
  await writeToFirebase(season, state, data.regionNames);

  displayStatus(currentTime, state, data);
  console.log("  ✅ Written to Firebase. App will auto-update.");
  console.log("  Type 'help' for commands.\n");

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let closed = false;
  rl.on("close", () => { closed = true; });

  const applyTime = async (newTime: Date) => {
    currentTime = newTime;
    state = computeStateAtTime(currentTime, data);
    await writeToFirebase(season, state, data.regionNames);
    displayStatus(currentTime, state, data);
    console.log("  ✅ Firebase updated.\n");
  };

  const prompt = () => {
    rl.question("⏰ > ", async (input) => {
      const trimmed = input.trim();
      const lower = trimmed.toLowerCase();
      const parts = lower.split(/\s+/);
      const cmd = parts[0];

      if (!cmd) { prompt(); return; }

      try {
        if (cmd === "quit" || cmd === "exit" || cmd === "q") {
          console.log("Exiting time machine.");
          rl.close();
          process.exit(0);
        }

        else if (cmd === "help" || cmd === "h") {
          displayHelp();
        }

        else if (cmd === "status" || cmd === "s") {
          displayStatus(currentTime, state, data);
        }

        else if (cmd === "games" || cmd === "g") {
          displayGames(state, data, parts[1]);
        }

        else if (cmd === "goto") {
          const rest = trimmed.slice(5).trim();
          const newTime = parseDateTime(rest);
          if (!newTime) {
            console.log("  Invalid format. Use: goto YYYY-MM-DD [HH:MM]");
          } else {
            await applyTime(newTime);
          }
        }

        else if (cmd === "reset") {
          await applyTime(getScenarioTime("pre", data)!);
        }

        else if (cmd === "scenario" || cmd === "sc") {
          const name = parts[1];
          if (!name || !(SCENARIO_NAMES as readonly string[]).includes(name)) {
            console.log("  Available scenarios:");
            for (const n of SCENARIO_NAMES) {
              console.log(`    ${n.padEnd(14)} ${SCENARIO_DESCRIPTIONS[n]}`);
            }
          } else {
            const t = getScenarioTime(name, data);
            if (t) {
              await applyTime(t);
            } else {
              console.log(`  Could not resolve scenario "${name}"`);
            }
          }
        }

        else if (lower === "next day" || lower === "nd") {
          const currentDate = formatDate(currentTime);
          const nextDate = data.gameDates.find((d) => d > currentDate);
          if (nextDate) {
            await applyTime(new Date(`${nextDate}T10:00:00`));
          } else {
            console.log("  No more game days.");
          }
        }

        else if (lower === "next hour" || lower === "nh") {
          await applyTime(new Date(currentTime.getTime() + 60 * 60 * 1000));
        }

        else if (lower === "next game" || lower === "ng") {
          const now = currentTime.getTime();
          const transitions: number[] = [];
          for (const g of Object.values(data.completeGames)) {
            const start = g.slotStart.getTime();
            const end = start + GAME_DURATION_MS;
            if (start > now) transitions.push(start);
            if (end > now) transitions.push(end);
          }
          if (transitions.length > 0) {
            transitions.sort((a, b) => a - b);
            await applyTime(new Date(transitions[0]));
          } else {
            console.log("  No more game state changes.");
          }
        }

        else if (lower === "finish round" || lower === "fr") {
          const activeRound = ROUND_ORDER.find((r) =>
            Object.values(state.games).some((g: any) => g.round === r && g.status !== "post")
          );
          if (!activeRound) {
            console.log("  All games complete.");
          } else {
            const roundGames = Object.values(data.completeGames).filter((g) => g.round === activeRound);
            const latestEnd = Math.max(...roundGames.map((g) => g.slotStart.getTime() + GAME_DURATION_MS));
            await applyTime(new Date(latestEnd));
          }
        }

        else if (lower === "finish day" || lower === "fd") {
          const tDate = formatDate(currentTime);
          const todaysGames = Object.values(data.completeGames).filter((g) => g.date === tDate);
          if (todaysGames.length === 0) {
            console.log("  No games today. Use 'next day' to advance.");
          } else {
            const latestEnd = Math.max(...todaysGames.map((g) => g.slotStart.getTime() + GAME_DURATION_MS));
            await applyTime(new Date(latestEnd));
          }
        }

        else if (cmd === "score") {
          console.log("  Recalculating scores...");
          await recalculateScores(season);
        }

        else if (cmd === "seed") {
          await seedTestData(season);
        }

        else {
          console.log(`  Unknown command: "${trimmed}". Type 'help' for commands.`);
        }

      } catch (err: any) {
        console.error(`  Error: ${err.message}`);
      }

      if (!closed) prompt();
    });
  };

  prompt();
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
