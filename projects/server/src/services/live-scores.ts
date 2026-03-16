import { db } from "../firebase";
import type { Tournament, Game, GameStatus } from "@madness/shared";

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

// --- Bracket API types (structural data: winners, bracket advancement) ---

interface BdlBracketTeam {
  id: number;
  score: number | null;
  winner: boolean | null;
}

interface BdlBracketGame {
  game_id: number;
  round: number;
  bracket_location: number;
  home_team: BdlBracketTeam;
  away_team: BdlBracketTeam;
  status: string;
  status_detail: string;
}

// --- Games API types (live scores during games) ---

interface BdlLiveGame {
  id: number;
  status: string;
  period_detail: string;
  home_team: { id: number };
  visitor_team: { id: number };
  home_score: number | null;
  away_score: number | null;
}

async function fetchBracket(season: number): Promise<BdlBracketGame[]> {
  const res = await fetch(`${BDL_BASE}/bracket?season=${season}&per_page=100`, {
    headers: { Authorization: BDL_API_KEY },
  });
  if (!res.ok) throw new Error(`BDL bracket API error: ${res.status} ${res.statusText}`);
  const json = await res.json();
  return json.data;
}

async function fetchGamesByDate(season: number, date: string): Promise<BdlLiveGame[]> {
  const res = await fetch(
    `${BDL_BASE}/games?seasons[]=${season}&dates[]=${date}&postseason=true&per_page=100`,
    { headers: { Authorization: BDL_API_KEY } }
  );
  if (!res.ok) throw new Error(`BDL games API error: ${res.status} ${res.statusText}`);
  const json = await res.json();
  return json.data;
}

export async function updateLiveScores(): Promise<{ updated: number }> {
  // Find latest tournament
  const snap = await db.ref("tournaments").get();
  if (!snap.exists()) return { updated: 0 };

  const tournaments = snap.val() as Record<string, Tournament>;
  const latest = Object.values(tournaments).sort(
    (a, b) => b.year - a.year
  )[0];
  if (!latest) return { updated: 0 };

  // Build two lookups for matching BDL games to Firebase games:
  // 1. bdlGameId → game (direct match for games from BDL)
  // 2. round_gameIndex → game (fallback for generated games with bdlGameId=0)
  const bdlIdToGame: Record<number, { key: string; game: Game }> = {};
  const roundIndexToGame: Record<string, { key: string; game: Game }> = {};
  for (const [key, game] of Object.entries(latest.games)) {
    if (game.bdlGameId) {
      bdlIdToGame[game.bdlGameId] = { key, game };
    }
    roundIndexToGame[`${game.round}_${game.gameIndex}`] = { key, game };
  }

  // Fetch bracket API for structural data (winners, bracket advancement, team slots)
  const bracketGames = await fetchBracket(latest.year);

  // Fetch today's games from games API for live scores
  const today = new Date().toISOString().slice(0, 10);
  const liveGames = await fetchGamesByDate(latest.year, today);

  // Index live games by ID for quick lookup
  const liveById: Record<number, BdlLiveGame> = {};
  for (const g of liveGames) {
    liveById[g.id] = g;
  }

  // Build multi-path update
  const updates: Record<string, any> = {};
  const basePath = `tournaments/${latest.id}/games`;
  let updatedCount = 0;

  // Track virtual team → real team transitions for pick migration
  const playinMigrations: { from: string; to: string }[] = [];

  for (const bdl of bracketGames) {
    // Match by bdlGameId first, then fall back to round + gameIndex
    let entry = bdlIdToGame[bdl.game_id];
    if (!entry) {
      const round = ROUND_MAP[bdl.round];
      if (round) {
        entry = roundIndexToGame[`${round}_${bdl.bracket_location}`];
      }
    }
    if (!entry) continue;

    const gamePath = `${basePath}/${entry.key}`;

    const homeTeamId = bdl.home_team?.id ? `team_${bdl.home_team.id}` : null;
    const awayTeamId = bdl.away_team?.id ? `team_${bdl.away_team.id}` : null;

    let winnerId: string | null = null;
    if (bdl.home_team?.winner === true && homeTeamId) winnerId = homeTeamId;
    else if (bdl.away_team?.winner === true && awayTeamId) winnerId = awayTeamId;

    // Use live scores from games API if available (works during games),
    // fall back to bracket API scores (populated after game ends)
    const live = liveById[bdl.game_id];
    const topScore = live?.home_score ?? bdl.home_team.score;
    const bottomScore = live?.away_score ?? bdl.away_team.score;
    const status = (live?.status ?? bdl.status) as GameStatus;
    const statusDetail = live?.period_detail ?? bdl.status_detail;

    updates[`${gamePath}/topScore`] = topScore;
    updates[`${gamePath}/bottomScore`] = bottomScore;
    updates[`${gamePath}/winnerId`] = winnerId;
    updates[`${gamePath}/status`] = status;
    updates[`${gamePath}/statusDetail`] = statusDetail;
    if (homeTeamId) updates[`${gamePath}/topTeamId`] = homeTeamId;
    if (awayTeamId) updates[`${gamePath}/bottomTeamId`] = awayTeamId;

    // Link generated game to its BDL ID for future direct lookups
    if (!entry.game.bdlGameId && bdl.game_id) {
      updates[`${gamePath}/bdlGameId`] = bdl.game_id;
    }

    // Detect virtual play-in team → real team transition on R64 games
    const oldBottom = entry.game.bottomTeamId;
    if (oldBottom?.startsWith("team_playin_") && awayTeamId && awayTeamId !== oldBottom) {
      playinMigrations.push({ from: oldBottom, to: awayTeamId });
    }

    updatedCount++;
  }

  // Update tournament status (exclude play-in games — play-ins going live
  // Tuesday should NOT lock brackets; only R64+ games going live matter)
  const mainDrawGames = bracketGames.filter((g) => g.round >= 1);
  const allPost = mainDrawGames.length > 0 && mainDrawGames.every((g) => g.status === "post");
  const anyActive = mainDrawGames.some(
    (g) => g.status === "in" || g.status === "post"
  );
  const tournamentStatus = allPost
    ? "complete"
    : anyActive
      ? "active"
      : "pre";
  updates[`tournaments/${latest.id}/status`] = tournamentStatus;

  // Atomic write for tournament data
  await db.ref().update(updates);

  // Migrate bracket picks from virtual play-in teams to real teams
  if (playinMigrations.length > 0) {
    await migratePlayinPicks(playinMigrations);
  }

  return { updated: updatedCount };
}

/**
 * When a play-in game resolves, migrate all bracket picks and sure losers
 * from the virtual team ID (team_playin_X) to the real winner's team ID.
 */
async function migratePlayinPicks(
  migrations: { from: string; to: string }[]
): Promise<void> {
  const migrationMap = new Map(migrations.map((m) => [m.from, m.to]));

  // Scan all user brackets
  const bracketsSnap = await db.ref("brackets").get();
  if (!bracketsSnap.exists()) return;

  const updates: Record<string, any> = {};
  const allUsers = bracketsSnap.val() as Record<string, Record<string, any>>;

  for (const [userId, userBrackets] of Object.entries(allUsers)) {
    for (const [bracketId, bracket] of Object.entries(userBrackets)) {
      // Migrate picks
      if (bracket.picks) {
        for (const [gameId, pick] of Object.entries(bracket.picks as Record<string, any>)) {
          const realTeam = migrationMap.get(pick.pickedTeamId);
          if (realTeam) {
            updates[`brackets/${userId}/${bracketId}/picks/${gameId}/pickedTeamId`] = realTeam;
          }
        }
      }

      // Migrate repicks
      if (bracket.repicks) {
        for (const [gameId, pick] of Object.entries(bracket.repicks as Record<string, any>)) {
          const realTeam = migrationMap.get(pick.pickedTeamId);
          if (realTeam) {
            updates[`brackets/${userId}/${bracketId}/repicks/${gameId}/pickedTeamId`] = realTeam;
          }
        }
      }

      // Migrate sure losers array
      if (bracket.sureLosers && Array.isArray(bracket.sureLosers)) {
        const newSureLosers = bracket.sureLosers.map(
          (id: string) => migrationMap.get(id) ?? id
        );
        if (JSON.stringify(newSureLosers) !== JSON.stringify(bracket.sureLosers)) {
          updates[`brackets/${userId}/${bracketId}/sureLosers`] = newSureLosers;
        }
      }
    }
  }

  if (Object.keys(updates).length > 0) {
    await db.ref().update(updates);
    console.log(`Migrated ${Object.keys(updates).length} bracket fields for play-in resolution`);
  }
}
