import { db } from "../firebase";
import type { Tournament, Game, GameStatus } from "@madness/shared";

const BDL_API_KEY = "d48dff07-3463-4940-9622-55616adbc746";
const BDL_BASE = "https://api.balldontlie.io/ncaab/v1";

// --- Bracket API types (structural data: winners, bracket advancement) ---

interface BdlBracketTeam {
  id: number;
  score: number | null;
  winner: boolean | null;
}

interface BdlBracketGame {
  game_id: number;
  round: number;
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

  // Build bdlGameId → firebase game mapping
  const bdlIdToGame: Record<number, { key: string; game: Game }> = {};
  for (const [key, game] of Object.entries(latest.games)) {
    if (game.bdlGameId) {
      bdlIdToGame[game.bdlGameId] = { key, game };
    }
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

  for (const bdl of bracketGames) {
    const entry = bdlIdToGame[bdl.game_id];
    if (!entry) continue;

    const gamePath = `${basePath}/${entry.key}`;

    const homeTeamId = `team_${bdl.home_team.id}`;
    const awayTeamId = `team_${bdl.away_team.id}`;

    let winnerId: string | null = null;
    if (bdl.home_team.winner === true) winnerId = homeTeamId;
    else if (bdl.away_team.winner === true) winnerId = awayTeamId;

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
    updates[`${gamePath}/topTeamId`] = homeTeamId;
    updates[`${gamePath}/bottomTeamId`] = awayTeamId;
    updatedCount++;
  }

  // Update tournament status
  const allPost = bracketGames.every((g) => g.status === "post");
  const anyActive = bracketGames.some(
    (g) => g.status === "in" || g.status === "post"
  );
  const tournamentStatus = allPost
    ? "complete"
    : anyActive
      ? "active"
      : "pre";
  updates[`tournaments/${latest.id}/status`] = tournamentStatus;

  // Atomic write
  await db.ref().update(updates);

  return { updated: updatedCount };
}
