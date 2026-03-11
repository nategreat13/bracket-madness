/**
 * Fetches March Madness bracket data from balldontlie.io and seeds
 * the Firebase Realtime Database with tournament, teams, and games.
 *
 * Usage: npx ts-node --project tsconfig.json src/scripts/seed-tournament.ts [season]
 *   Default season: 2024
 */
import dotenv from "dotenv";
dotenv.config({ path: ".secret.local" });
process.env.GOOGLE_APPLICATION_CREDENTIALS = "./service-account.json";

import { initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";

initializeApp({
  databaseURL: "https://madness-f6029-default-rtdb.firebaseio.com",
});

const db = getDatabase();

const BDL_API_KEY = "d48dff07-3463-4940-9622-55616adbc746";
const BDL_BASE = "https://api.balldontlie.io/ncaab/v1";

// Map API round numbers to our Round type
const ROUND_MAP: Record<number, string> = {
  0: "PLAYIN",
  1: "R64",
  2: "R32",
  3: "S16",
  4: "E8",
  5: "F4",
  6: "CHAMPIONSHIP",
};

// Map bracket_location ranges in R64 to regions
// 1-8 = region 0, 9-16 = region 1, 17-24 = region 2, 25-32 = region 3
function getRegionForLocation(round: number, bracketLocation: number): string {
  // For R64, locations directly map to regions
  if (round === 1) {
    if (bracketLocation <= 8) return "region_0";
    if (bracketLocation <= 16) return "region_1";
    if (bracketLocation <= 24) return "region_2";
    return "region_3";
  }
  // For later rounds, derive from halving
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
  // F4 and Championship span regions
  if (round === 5 || round === 6) return "Final Four";
  // Play-in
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
  // Use the #1 seeds from R64 to name the regions
  const regionNames: Record<string, string> = {};
  const r64Games = games.filter((g) => g.round === 1);

  for (const g of r64Games) {
    const region = getRegionForLocation(g.round, g.bracket_location);
    const home = g.home_team;
    if (home.seed === "1" && !regionNames[region]) {
      // Name region after the #1 seed's location or just use their name
      regionNames[region] = home.college;
    }
  }

  // Fallback region names
  const fallbacks = ["East", "West", "South", "Midwest"];
  for (let i = 0; i < 4; i++) {
    const key = `region_${i}`;
    if (!regionNames[key]) regionNames[key] = fallbacks[i];
  }
  regionNames["Final Four"] = "Final Four";
  regionNames["playin"] = "Play-In";

  return regionNames;
}

function parseArgs() {
  const args = process.argv.slice(2);
  let season = 2024;
  let prefix: string | null = null;
  let pre = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--prefix" && args[i + 1]) {
      prefix = args[i + 1];
      i++;
    } else if (args[i] === "--pre") {
      pre = true;
    } else if (!args[i].startsWith("--")) {
      season = parseInt(args[i], 10);
    }
  }

  return { season, prefix, pre };
}

async function main() {
  const { season, prefix, pre } = parseArgs();
  console.log(`Fetching bracket for season ${season}...`);
  if (prefix) console.log(`Using RTDB prefix: ${prefix}/`);
  if (pre) console.log(`Stripping results — forcing tournament to "pre" status with future dates`);

  const bdlGames = await fetchBracket(season);
  console.log(`Got ${bdlGames.length} games`);

  // When --pre, compute an offset to shift all game dates into the future
  let dateOffsetMs = 0;
  if (pre && bdlGames.length > 0) {
    const earliest = Math.min(...bdlGames.map((g) => new Date(g.date).getTime()));
    const sevenDaysFromNow = Date.now() + 7 * 24 * 60 * 60 * 1000;
    dateOffsetMs = sevenDaysFromNow - earliest;
  }

  if (bdlGames.length === 0) {
    console.error("No games found for this season. Try a different year.");
    process.exit(1);
  }

  const regionNames = resolveRegionNames(bdlGames);
  console.log("Regions:", regionNames);

  // Build teams map — collect all unique teams
  const teamsMap: Record<string, any> = {};
  for (const g of bdlGames) {
    for (const t of [g.home_team, g.away_team]) {
      const teamId = `team_${t.id}`;
      if (!teamsMap[teamId]) {
        // Find this team's seed from R64 (play-in teams may appear with different context)
        teamsMap[teamId] = {
          id: teamId,
          bdlId: t.id,
          name: t.college,
          fullName: t.full_name,
          abbreviation: t.abbreviation,
          seed: parseInt(t.seed, 10) || 0,
          region: "", // will be set below
        };
      }
    }
  }

  // Assign regions based on R64 appearances
  const r64Games = bdlGames.filter((g) => g.round === 1);
  for (const g of r64Games) {
    const region = getRegionForLocation(g.round, g.bracket_location);
    const regionName = regionNames[region] || region;
    for (const t of [g.home_team, g.away_team]) {
      const teamId = `team_${t.id}`;
      if (teamsMap[teamId]) {
        teamsMap[teamId].region = regionName;
      }
    }
  }

  // Build games map
  const gamesMap: Record<string, any> = {};
  for (const g of bdlGames) {
    const gameId = `game_${g.game_id}`;
    const round = ROUND_MAP[g.round] || `ROUND_${g.round}`;
    const region = getRegionForLocation(g.round, g.bracket_location);
    const regionName = regionNames[region] || region;

    const homeTeamId = `team_${g.home_team.id}`;
    const awayTeamId = `team_${g.away_team.id}`;

    let winnerId: string | null = null;
    if (!pre) {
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
      topScore: pre ? null : g.home_team.score,
      bottomScore: pre ? null : g.away_team.score,
      gameIndex: g.bracket_location,
      date: pre ? new Date(new Date(g.date).getTime() + dateOffsetMs).toISOString() : g.date,
      location: g.location,
      status: pre ? "pre" : g.status,
      statusDetail: pre ? "" : g.status_detail,
    };
  }

  // Determine tournament status
  let tournamentStatus: string;
  if (pre) {
    tournamentStatus = "pre";
  } else {
    const allPost = bdlGames.every((g) => g.status === "post");
    const anyInProgress = bdlGames.some((g) => g.status === "in");
    tournamentStatus = allPost ? "complete" : anyInProgress ? "active" : "pre";
  }

  const tournament = {
    id: `tournament_${season}`,
    year: season,
    status: tournamentStatus,
    teams: teamsMap,
    games: gamesMap,
    regionNames,
  };

  console.log(
    `Writing tournament: ${Object.keys(teamsMap).length} teams, ${Object.keys(gamesMap).length} games, status=${tournamentStatus}`
  );

  // Write to Firebase
  const dbPath = prefix
    ? `${prefix}/tournaments/tournament_${season}`
    : `tournaments/tournament_${season}`;
  await db.ref(dbPath).set(tournament);
  console.log(`Done! Tournament seeded to Firebase RTDB at ${dbPath}.`);

  process.exit(0);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
