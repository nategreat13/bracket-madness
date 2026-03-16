/**
 * Fetches March Madness bracket data from balldontlie.io and seeds
 * the Firebase Realtime Database with tournament, teams, and games.
 *
 * Usage: npx ts-node --project tsconfig.json src/scripts/seed-tournament.ts [season]
 *   Default season: 2025
 *
 * Options:
 *   --pre      Strip results and shift dates into the future (for testing)
 *   --prefix X Write under X/ prefix in RTDB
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

const ROUND_ORDER = ["R64", "R32", "S16", "E8", "F4", "CHAMPIONSHIP"];
const ROUND_SIZES: Record<string, number> = {
  R64: 32,
  R32: 16,
  S16: 8,
  E8: 4,
  F4: 2,
  CHAMPIONSHIP: 1,
};

// BDL round number for each round string (used for region calculation)
const ROUND_NUM: Record<string, number> = {
  R64: 1,
  R32: 2,
  S16: 3,
  E8: 4,
  F4: 5,
  CHAMPIONSHIP: 6,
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
  let season = 2025;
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
  console.log(`Got ${bdlGames.length} games from BDL`);

  // When --pre, compute an offset to shift all game dates into the future
  // Anchor on earliest R64 game so lock timer (based on R64 start) shows ~7 days
  let dateOffsetMs = 0;
  if (pre && bdlGames.length > 0) {
    const r64Dates = bdlGames
      .filter((g) => g.round === 1)
      .map((g) => new Date(g.date).getTime());
    const anchor = r64Dates.length > 0
      ? Math.min(...r64Dates)
      : Math.min(...bdlGames.map((g) => new Date(g.date).getTime()));
    const sevenDaysFromNow = Date.now() + 7 * 24 * 60 * 60 * 1000;
    dateOffsetMs = sevenDaysFromNow - anchor;
  }

  if (bdlGames.length === 0) {
    console.error("No games found for this season. Try a different year.");
    process.exit(1);
  }

  const regionNames = resolveRegionNames(bdlGames);
  console.log("Regions:", regionNames);

  // Build teams map — collect all unique teams (skip null teams from TBD slots)
  const teamsMap: Record<string, any> = {};
  for (const g of bdlGames) {
    for (const t of [g.home_team, g.away_team]) {
      if (!t || t.id == null) continue;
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
      if (!t || t.id == null) continue;
      const teamId = `team_${t.id}`;
      if (teamsMap[teamId]) {
        teamsMap[teamId].region = regionName;
      }
    }
  }

  // Build games map from BDL data
  const gamesMap: Record<string, any> = {};
  const existingRounds = new Set<string>();

  for (const g of bdlGames) {
    const gameId = `game_${g.game_id}`;
    const round = ROUND_MAP[g.round] || `ROUND_${g.round}`;
    const region = getRegionForLocation(g.round, g.bracket_location);
    const regionName = regionNames[region] || region;
    existingRounds.add(round);

    const homeTeamId = g.home_team?.id != null ? `team_${g.home_team.id}` : null;
    const awayTeamId = g.away_team?.id != null ? `team_${g.away_team.id}` : null;

    let winnerId: string | null = null;
    if (!pre) {
      if (g.home_team?.winner === true && homeTeamId) winnerId = homeTeamId;
      else if (g.away_team?.winner === true && awayTeamId) winnerId = awayTeamId;
    }

    gamesMap[gameId] = {
      id: gameId,
      bdlGameId: g.game_id,
      round,
      region: regionName,
      topTeamId: homeTeamId,
      bottomTeamId: awayTeamId,
      winnerId,
      topScore: pre ? null : (g.home_team?.score ?? null),
      bottomScore: pre ? null : (g.away_team?.score ?? null),
      gameIndex: g.bracket_location,
      date: pre ? new Date(new Date(g.date).getTime() + dateOffsetMs).toISOString() : g.date,
      location: g.location,
      status: pre ? "pre" : g.status,
      statusDetail: pre ? "" : g.status_detail,
    };
  }

  // Generate missing round games (BDL only has rounds that exist; pre-tournament
  // may only have play-in + R64, so we need to create R32 through Championship)
  const latestR64Date = Math.max(
    ...r64Games.map((g) => new Date(g.date).getTime())
  );
  // Approximate day offsets from last R64 game for each round
  const dayOffsets: Record<string, number> = {
    R32: 2,
    S16: 8,
    E8: 10,
    F4: 17,
    CHAMPIONSHIP: 19,
  };

  let generatedCount = 0;
  for (const round of ROUND_ORDER) {
    if (existingRounds.has(round)) continue;
    const size = ROUND_SIZES[round];
    const roundNum = ROUND_NUM[round];
    const daysOffset = dayOffsets[round] || 0;
    const roundDate = new Date(latestR64Date + daysOffset * 24 * 60 * 60 * 1000);

    for (let idx = 1; idx <= size; idx++) {
      const gameId = `game_gen_${round}_${idx}`;
      const region = getRegionForLocation(roundNum, idx);
      const regionName = regionNames[region] || region;

      gamesMap[gameId] = {
        id: gameId,
        bdlGameId: 0,
        round,
        region: regionName,
        topTeamId: null,
        bottomTeamId: null,
        winnerId: null,
        topScore: null,
        bottomScore: null,
        gameIndex: idx,
        date: pre
          ? new Date(roundDate.getTime() + dateOffsetMs).toISOString()
          : roundDate.toISOString(),
        location: "",
        status: "pre",
        statusDetail: "",
      };
      generatedCount++;
    }
  }
  if (generatedCount > 0) {
    console.log(`Generated ${generatedCount} placeholder games for missing rounds`);
  }

  // Create virtual play-in teams for R64 games fed by play-ins.
  // Runs when --pre (re-seeding completed data as pre) OR when R64 has NULL away teams.
  const playinBdlGames = bdlGames
    .filter((g) => g.round === 0)
    .sort((a, b) => a.bracket_location - b.bracket_location);
  const r64BdlGames = bdlGames
    .filter((g) => g.round === 1)
    .sort((a, b) => a.bracket_location - b.bracket_location);

  if (playinBdlGames.length > 0) {
    const assignedR64Games = new Set<number>();

    for (const pig of playinBdlGames) {
      if (!pig.home_team?.id || !pig.away_team?.id) continue;

      const homeId = `team_${pig.home_team.id}`;
      const awayId = `team_${pig.away_team.id}`;
      const homeTeam = teamsMap[homeId];
      const awayTeam = teamsMap[awayId];
      if (!homeTeam || !awayTeam) continue;

      // Find R64 game: check if either play-in team appears as away_team
      let r64Entry = r64BdlGames.find(
        (g) =>
          !assignedR64Games.has(g.game_id) &&
          g.away_team?.id != null &&
          (g.away_team.id === pig.home_team.id || g.away_team.id === pig.away_team.id)
      );

      // Fallback: match by seed (home seed + away seed = 17) with null away
      if (!r64Entry) {
        const playinSeed = parseInt(pig.home_team.seed, 10);
        const oppSeed = 17 - playinSeed;
        r64Entry = r64BdlGames.find(
          (g) =>
            !assignedR64Games.has(g.game_id) &&
            g.away_team?.id == null &&
            parseInt(g.home_team.seed, 10) === oppSeed
        );
      }

      if (!r64Entry) {
        console.warn(`Could not find R64 game for play-in game ${pig.game_id}`);
        continue;
      }

      assignedR64Games.add(r64Entry.game_id);
      const r64GameId = `game_${r64Entry.game_id}`;
      const r64Game = gamesMap[r64GameId];
      if (!r64Game) continue;

      // Only create virtual team if --pre or the R64 slot is actually TBD
      if (!pre && r64Entry.away_team?.id != null) continue;

      // Create virtual team with combined name
      const virtualTeamId = `team_playin_${pig.bracket_location}`;
      teamsMap[virtualTeamId] = {
        id: virtualTeamId,
        name: `${homeTeam.name} / ${awayTeam.name}`,
        seed: homeTeam.seed,
        region: r64Game.region,
      };

      r64Game.bottomTeamId = virtualTeamId;

      console.log(
        `Play-in ${pig.bracket_location}: ${homeTeam.name} / ${awayTeam.name} → R64 game ${r64Entry.bracket_location} (vs ${r64Entry.home_team.college})`
      );
    }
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
