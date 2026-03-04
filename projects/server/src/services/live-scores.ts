import { db } from "../firebase";
import type { Tournament, Game, GameStatus } from "@madness/shared";

const BDL_API_KEY = "d48dff07-3463-4940-9622-55616adbc746";
const BDL_BASE = "https://api.balldontlie.io/ncaab/v1";

interface BdlTeam {
  id: number;
  score: number | null;
  winner: boolean | null;
}

interface BdlGame {
  game_id: number;
  round: number;
  home_team: BdlTeam;
  away_team: BdlTeam;
  status: string;
  status_detail: string;
}

async function fetchBracket(season: number): Promise<BdlGame[]> {
  const res = await fetch(`${BDL_BASE}/bracket?season=${season}&per_page=100`, {
    headers: { Authorization: BDL_API_KEY },
  });
  if (!res.ok) throw new Error(`BDL API error: ${res.status} ${res.statusText}`);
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

  // Fetch live data from BDL
  const bdlGames = await fetchBracket(latest.year);

  // Build bdlGameId → firebase game mapping
  const bdlIdToGame: Record<number, { key: string; game: Game }> = {};
  for (const [key, game] of Object.entries(latest.games)) {
    if (game.bdlGameId) {
      bdlIdToGame[game.bdlGameId] = { key, game };
    }
  }

  // Build multi-path update
  const updates: Record<string, any> = {};
  const basePath = `tournaments/${latest.id}/games`;
  let updatedCount = 0;

  for (const bdl of bdlGames) {
    const entry = bdlIdToGame[bdl.game_id];
    if (!entry) continue;

    const gamePath = `${basePath}/${entry.key}`;
    const status = bdl.status as GameStatus;

    const homeTeamId = `team_${bdl.home_team.id}`;
    const awayTeamId = `team_${bdl.away_team.id}`;

    let winnerId: string | null = null;
    if (bdl.home_team.winner === true) winnerId = homeTeamId;
    else if (bdl.away_team.winner === true) winnerId = awayTeamId;

    updates[`${gamePath}/topScore`] = bdl.home_team.score;
    updates[`${gamePath}/bottomScore`] = bdl.away_team.score;
    updates[`${gamePath}/winnerId`] = winnerId;
    updates[`${gamePath}/status`] = status;
    updates[`${gamePath}/statusDetail`] = bdl.status_detail;
    updates[`${gamePath}/topTeamId`] = homeTeamId;
    updates[`${gamePath}/bottomTeamId`] = awayTeamId;
    updatedCount++;
  }

  // Update tournament status
  const allPost = bdlGames.every((g) => g.status === "post");
  const anyActive = bdlGames.some(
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
