/**
 * Seeds RTDB with a realistic group at end-of-R32 for screenshots/review.
 *
 * Creates:
 *  - Tournament (2024 BDL data, R64+R32 complete, S16+ set to pre)
 *  - 12 fake users + 1 real user
 *  - 1 group with dynamic scoring, sure losers, repicks
 *  - 12 brackets with varied scores and sure losers
 *  - Computed scores
 *
 * Usage:
 *   npx ts-node --project tsconfig.json src/scripts/seed-test-screenshots.ts
 *   npx ts-node --project tsconfig.json src/scripts/seed-test-screenshots.ts --prefix app-store-test
 */
import dotenv from "dotenv";
dotenv.config({ path: ".secret.local" });
process.env.GOOGLE_APPLICATION_CREDENTIALS = "./service-account.json";

import { initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import {
  calculateBracketScore,
  calculateSurePickScore,
  calculateTotalScore,
  effectivePicks,
} from "@madness/shared";
import type { ScoringMatrix, SurePickConfig } from "@madness/shared";

initializeApp({
  databaseURL: "https://madness-f6029-default-rtdb.firebaseio.com",
});
const db = getDatabase();

// ── BDL API ──────────────────────────────────────────────────────────
const BDL_API_KEY = "d48dff07-3463-4940-9622-55616adbc746";
const BDL_BASE = "https://api.balldontlie.io/ncaab/v1";

const ROUND_MAP: Record<number, string> = {
  0: "PLAYIN",
  1: "R64",
  2: "R32",
  3: "S16",
  4: "E8",
  5: "F4",
  6: "CHAMPIONSHIP",
};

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

async function fetchBracket(season: number): Promise<BdlGame[]> {
  const res = await fetch(`${BDL_BASE}/bracket?season=${season}&per_page=100`, {
    headers: { Authorization: BDL_API_KEY },
  });
  if (!res.ok) throw new Error(`API error: ${res.status} ${res.statusText}`);
  const json = await res.json();
  return json.data;
}

function resolveRegionNames(games: BdlGame[]): Record<string, string> {
  const regionNames: Record<string, string> = {};
  const r64Games = games.filter((g) => g.round === 1);
  for (const g of r64Games) {
    const region = getRegionForLocation(g.round, g.bracket_location);
    const home = g.home_team;
    if (home.seed === "1" && !regionNames[region]) {
      regionNames[region] = home.college;
    }
  }
  const fallbacks = ["East", "West", "South", "Midwest"];
  for (let i = 0; i < 4; i++) {
    const key = `region_${i}`;
    if (!regionNames[key]) regionNames[key] = fallbacks[i];
  }
  regionNames["Final Four"] = "Final Four";
  regionNames["playin"] = "Play-In";
  return regionNames;
}

// ── CLI args ─────────────────────────────────────────────────────────
function parseArgs() {
  const args = process.argv.slice(2);
  let prefix = "test";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--prefix" && args[i + 1]) {
      prefix = args[i + 1];
      i++;
    }
  }
  return { prefix };
}

// ── Constants ────────────────────────────────────────────────────────
const NATE_USER_ID = "user_Dlcnux5ttAacbEYGnmKdq88uzQB3";
const REVIEW_USER_ID = "user_D2SYC7IMtsRfcdCBH4LPfwWBiEo1";
const GROUP_ID = "group_screenshot_001";
const TOURNAMENT_ID = "tournament_2024";

const BRACKET_NAMES = [
  "Chalk City",
  "Cinderella Story",
  "Full Court Press",
  "Upset Special",
  "Seeds of Doubt",
  "Bracket Buster",
  "Nothing But Net",
  "March to Glory",
  "Court Vision",
  "The Sleeper Pick",
  "Buzzer Beater",
  "Glass Slipper",
];

const FAKE_USERS = [
  { id: "user_fake_01", displayName: "Jordan Wells" },
  { id: "user_fake_02", displayName: "Alex Rivera" },
  { id: "user_fake_03", displayName: "Sam Okafor" },
  { id: "user_fake_04", displayName: "Taylor Chen" },
  { id: "user_fake_05", displayName: "Morgan Park" },
  { id: "user_fake_06", displayName: "Casey Brooks" },
  { id: "user_fake_07", displayName: "Riley Hayes" },
  { id: "user_fake_08", displayName: "Drew Patel" },
  { id: "user_fake_09", displayName: "Jamie Nguyen" },
  { id: "user_fake_10", displayName: "Quinn Torres" },
  { id: "user_fake_11", displayName: "Avery Kim" },
];

// Real user gets bracket index 6 ("Nothing But Net") — mid-pack position
const REAL_USER_BRACKET_INDEX = 6;

// Correctness rates for each bracket (R64+R32 picks) — creates score spread
const CORRECTNESS_RATES = [
  0.94, // Chalk City — high scorer
  0.6,  // Cinderella Story — lots of upsets picked
  0.88, // Full Court Press
  0.65, // Upset Special
  0.78, // Seeds of Doubt
  0.7,  // Bracket Buster
  0.82, // Nothing But Net (real user) — solid mid-pack
  0.9,  // March to Glory
  0.75, // Court Vision
  0.72, // The Sleeper Pick
  0.85, // Buzzer Beater
  0.62, // Glass Slipper
];

// ── Scoring Matrix ───────────────────────────────────────────────────
function buildScoringMatrix(): ScoringMatrix {
  const rounds = ["R64", "R32", "S16", "E8", "F4", "CHAMPIONSHIP"] as const;
  const base: Record<string, number> = {
    R64: 1, R32: 2, S16: 4, E8: 8, F4: 16, CHAMPIONSHIP: 32,
  };
  const increment: Record<string, number> = {
    R64: 0.25, R32: 0.5, S16: 1, E8: 2, F4: 4, CHAMPIONSHIP: 8,
  };

  const matrix: ScoringMatrix = {};
  for (let seed = 1; seed <= 16; seed++) {
    matrix[seed] = {} as any;
    for (const round of rounds) {
      (matrix[seed] as any)[round] = base[round] + (seed - 1) * increment[round];
    }
  }
  return matrix;
}

// ── Seeded random for deterministic output ───────────────────────────
function mulberry32(seed: number) {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Build tournament with R64+R32 complete, S16+ pre ─────────────────
function buildTournament(bdlGames: BdlGame[], regionNames: Record<string, string>) {
  const teamsMap: Record<string, any> = {};
  for (const g of bdlGames) {
    for (const t of [g.home_team, g.away_team]) {
      const teamId = `team_${t.id}`;
      if (!teamsMap[teamId]) {
        teamsMap[teamId] = {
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
  const r64Games = bdlGames.filter((g) => g.round === 1);
  for (const g of r64Games) {
    const region = getRegionForLocation(g.round, g.bracket_location);
    const regionName = regionNames[region] || region;
    for (const t of [g.home_team, g.away_team]) {
      const teamId = `team_${t.id}`;
      if (teamsMap[teamId]) teamsMap[teamId].region = regionName;
    }
  }

  const gamesMap: Record<string, any> = {};
  for (const g of bdlGames) {
    if (g.round === 0) continue; // skip play-in
    const gameId = `game_${g.game_id}`;
    const round = ROUND_MAP[g.round] || `ROUND_${g.round}`;
    const region = getRegionForLocation(g.round, g.bracket_location);
    const regionName = regionNames[region] || region;

    const homeTeamId = `team_${g.home_team.id}`;
    const awayTeamId = `team_${g.away_team.id}`;

    const isCompleted = g.round <= 2; // R64 (1) and R32 (2) are complete

    let winnerId: string | null = null;
    if (isCompleted) {
      if (g.home_team.winner === true) winnerId = homeTeamId;
      else if (g.away_team.winner === true) winnerId = awayTeamId;
    }

    gamesMap[gameId] = {
      id: gameId,
      bdlGameId: g.game_id,
      round,
      region: regionName,
      topTeamId: homeTeamId,
      bottomTeamId: awayTeamId,
      winnerId,
      topScore: isCompleted ? g.home_team.score : null,
      bottomScore: isCompleted ? g.away_team.score : null,
      gameIndex: g.bracket_location,
      date: g.date,
      location: g.location,
      status: isCompleted ? "post" : "pre",
      statusDetail: isCompleted ? g.status_detail : "",
    };
  }

  return {
    id: TOURNAMENT_ID,
    year: 2024,
    status: "active",
    teams: teamsMap,
    games: gamesMap,
    regionNames,
  };
}

// ── Generate bracket picks ───────────────────────────────────────────
function generateBracketPicks(
  tournament: any,
  bracketIndex: number,
  rand: () => number
): { picks: Record<string, any>; sureLosers: string[] } {
  const games = tournament.games as Record<string, any>;
  const teams = tournament.teams as Record<string, any>;
  const correctnessRate = CORRECTNESS_RATES[bracketIndex];

  const picks: Record<string, any> = {};

  // Sort games by round order for proper advancement
  const roundOrder = ["R64", "R32", "S16", "E8", "F4", "CHAMPIONSHIP"];

  // Track which teams this bracket has advancing (for future rounds)
  const advancingTeams = new Set<string>();

  // Group games by round
  const gamesByRound: Record<string, any[]> = {};
  for (const game of Object.values(games)) {
    if (!gamesByRound[game.round]) gamesByRound[game.round] = [];
    gamesByRound[game.round].push(game);
  }

  for (const round of roundOrder) {
    const roundGames = gamesByRound[round] || [];
    // Sort by gameIndex for consistency
    roundGames.sort((a: any, b: any) => a.gameIndex - b.gameIndex);

    for (const game of roundGames) {
      const isCompletedRound = round === "R64" || round === "R32";

      if (isCompletedRound && game.winnerId) {
        // For completed games, pick correctly based on correctness rate
        const pickCorrectly = rand() < correctnessRate;

        if (pickCorrectly) {
          picks[game.id] = {
            gameId: game.id,
            pickedTeamId: game.winnerId,
          };
          advancingTeams.add(game.winnerId);
        } else {
          // Pick the loser
          const loserId =
            game.topTeamId === game.winnerId
              ? game.bottomTeamId
              : game.topTeamId;
          picks[game.id] = {
            gameId: game.id,
            pickedTeamId: loserId,
          };
          advancingTeams.add(loserId);
        }
      } else {
        // Future round — pick from teams we've been advancing
        // Find the two feeder games for this game
        const candidates: string[] = [];
        if (game.topTeamId && advancingTeams.has(game.topTeamId)) {
          candidates.push(game.topTeamId);
        }
        if (game.bottomTeamId && advancingTeams.has(game.bottomTeamId)) {
          candidates.push(game.bottomTeamId);
        }

        // For future rounds without known teams, we need to find who feeds in
        // Use the feeder map approach: find completed games that would feed this one
        if (candidates.length === 0) {
          // Fallback: use any teams from the same region that are advancing
          for (const tid of advancingTeams) {
            const team = teams[tid];
            if (team && team.region === game.region) {
              candidates.push(tid);
            }
          }
        }

        if (candidates.length >= 2) {
          // Pick one at random (slight preference for higher seeds = more "realistic")
          const sorted = candidates.sort((a, b) => {
            const seedA = teams[a]?.seed || 16;
            const seedB = teams[b]?.seed || 16;
            return seedA - seedB;
          });
          // Higher seed gets picked more often for chalk brackets, less for upset brackets
          const chalkBias = correctnessRate > 0.8 ? 0.7 : correctnessRate > 0.7 ? 0.5 : 0.35;
          const picked = rand() < chalkBias ? sorted[0] : sorted[sorted.length - 1];
          picks[game.id] = { gameId: game.id, pickedTeamId: picked };
          advancingTeams.add(picked);
        } else if (candidates.length === 1) {
          picks[game.id] = { gameId: game.id, pickedTeamId: candidates[0] };
          advancingTeams.add(candidates[0]);
        }
        // If no candidates, skip this game (shouldn't happen with valid data)
      }
    }
  }

  // Generate sure losers — pick 3 high-seed teams (likely to lose)
  const eliminatedTeams = new Set<string>();
  for (const game of Object.values(games)) {
    if (game.winnerId) {
      if (game.topTeamId && game.topTeamId !== game.winnerId)
        eliminatedTeams.add(game.topTeamId);
      if (game.bottomTeamId && game.bottomTeamId !== game.winnerId)
        eliminatedTeams.add(game.bottomTeamId);
    }
  }

  // Pick sure losers from teams with seeds 10-16 that haven't been eliminated yet
  // (still alive = risky but interesting sure loser picks)
  const aliveHighSeeds = Object.values(teams)
    .filter((t: any) => t.seed >= 8 && !eliminatedTeams.has(t.id))
    .sort((a: any, b: any) => b.seed - a.seed);

  const sureLosers: string[] = [];
  for (const team of aliveHighSeeds) {
    if (sureLosers.length >= 3) break;
    if (rand() < 0.6) {
      sureLosers.push((team as any).id);
    }
  }

  // If we didn't get 3, fill from eliminated high seeds (safe picks)
  if (sureLosers.length < 3) {
    const eliminatedHighSeeds = Object.values(teams)
      .filter((t: any) => t.seed >= 10 && eliminatedTeams.has(t.id))
      .sort((a: any, b: any) => b.seed - a.seed);
    for (const team of eliminatedHighSeeds) {
      if (sureLosers.length >= 3) break;
      if (!sureLosers.includes((team as any).id)) {
        sureLosers.push((team as any).id);
      }
    }
  }

  return { picks, sureLosers };
}

// ── Main ─────────────────────────────────────────────────────────────
async function main() {
  const { prefix } = parseArgs();
  const isAppStoreTest = prefix === "app-store-test";
  const realUserId = isAppStoreTest ? REVIEW_USER_ID : NATE_USER_ID;
  const realDisplayName = isAppStoreTest ? "App Reviewer" : "Nate";

  console.log(`Prefix: ${prefix}/`);
  console.log(`Real user: ${realUserId} (${realDisplayName})`);
  console.log("Fetching 2024 bracket from BDL API...");
  const bdlGames = await fetchBracket(2024);
  console.log(`Got ${bdlGames.length} games`);

  const regionNames = resolveRegionNames(bdlGames);
  console.log("Regions:", regionNames);

  // Build tournament with R64+R32 complete, S16+ pre
  const tournament = buildTournament(bdlGames, regionNames);
  const gameCount = Object.keys(tournament.games).length;
  const teamCount = Object.keys(tournament.teams).length;
  console.log(`Tournament: ${teamCount} teams, ${gameCount} games (R64+R32 complete, S16+ pre)`);

  // Build scoring matrix
  const scoringMatrix = buildScoringMatrix();

  const surePickConfig: SurePickConfig = {
    sureLosersEnabled: true,
    sureLoserCount: 3,
    sureLoserPenalty: 5,
  };

  // Build user list: 11 fake + 1 real
  const allUsers = [
    ...FAKE_USERS.map((u, i) => ({
      ...u,
      bracketIndex: i < REAL_USER_BRACKET_INDEX ? i : i + 1,
    })),
    {
      id: realUserId,
      displayName: realDisplayName,
      bracketIndex: REAL_USER_BRACKET_INDEX,
    },
  ].sort((a, b) => a.bracketIndex - b.bracketIndex);

  // Build all the RTDB data
  const updates: Record<string, any> = {};

  // 1. Tournament
  updates[`${prefix}/tournaments/${TOURNAMENT_ID}`] = tournament;

  // 2. Group
  const group = {
    id: GROUP_ID,
    name: "The Backboard Club",
    leaderId: realUserId,
    tournamentId: TOURNAMENT_ID,
    inviteCode: "DUNK2024",
    scoringMatrix,
    surePickConfig,
    repickConfig: { enabled: true, repickCount: 2 },
    maxBracketsPerUser: 1,
    enabledProps: [],
    propPointValues: {},
    createdAt: Date.now(),
  };
  updates[`${prefix}/groups/${GROUP_ID}`] = group;

  // 3. Users, brackets, group memberships
  const scoreUpdates: Record<string, any> = {};

  for (const user of allUsers) {
    const { id: userId, displayName, bracketIndex } = user;
    const bracketId = `bracket_ss_${String(bracketIndex + 1).padStart(2, "0")}`;
    const bracketName = BRACKET_NAMES[bracketIndex];

    // User profile (global — no prefix)
    if (userId !== realUserId) {
      updates[`users/${userId}`] = {
        id: userId,
        email: `${userId}@example.com`,
        displayName,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    }

    // Group membership
    updates[`${prefix}/groupMembers/${GROUP_ID}/${userId}`] = true;
    updates[`${prefix}/userGroups/${userId}/${GROUP_ID}`] = true;
    updates[`${prefix}/groupBrackets/${GROUP_ID}/${userId}/${bracketId}`] = true;

    // Generate picks with deterministic randomness
    const rand = mulberry32(bracketIndex * 1000 + 42);
    const { picks, sureLosers } = generateBracketPicks(
      tournament,
      bracketIndex,
      rand
    );

    const bracket = {
      id: bracketId,
      name: bracketName,
      userId,
      groupId: GROUP_ID,
      picks,
      sureLosers,
      repicksUsed: 0,
      repicks: {},
      submittedAt: Date.now() - 7 * 24 * 60 * 60 * 1000, // 1 week ago
      lockedAt: Date.now() - 7 * 24 * 60 * 60 * 1000,
    };

    updates[`${prefix}/brackets/${userId}/${bracketId}`] = bracket;
    updates[`${prefix}/surePicks/${GROUP_ID}/${userId}/${bracketId}`] = {
      sureLosers,
    };

    // Compute score
    const bracketScore = calculateBracketScore(
      effectivePicks(bracket),
      tournament.games,
      tournament.teams,
      scoringMatrix
    );
    const surePickScore = calculateSurePickScore(
      sureLosers,
      tournament.games,
      surePickConfig
    );
    const total = calculateTotalScore(bracketScore, surePickScore, 0);

    scoreUpdates[bracketId] = {
      userId,
      bracketName,
      ...total,
    };

    console.log(
      `  ${bracketName} (${displayName}): bracket=${bracketScore} surePick=${surePickScore} total=${total.totalScore} picks=${Object.keys(picks).length}`
    );
  }

  updates[`${prefix}/scores/${GROUP_ID}`] = scoreUpdates;

  // Write everything to Firebase in one multi-path update
  console.log("\nWriting to Firebase RTDB...");
  await db.ref().update(updates);
  console.log(`Done! Screenshot data seeded under ${prefix}/ prefix.`);
  console.log(`  Group: ${GROUP_ID}`);
  console.log(`  Tournament: ${TOURNAMENT_ID}`);
  console.log(`  Brackets: ${allUsers.length}`);

  process.exit(0);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
