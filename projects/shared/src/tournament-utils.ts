import type { Game } from './models/tournament';

export function getTournamentStartDate(games: Record<string, Game>): Date | null {
  const r64Games = Object.values(games).filter((g) => g.round === 'R64');
  if (r64Games.length === 0) return null;

  const dates = r64Games
    .map((g) => new Date(g.date))
    .filter((d) => !isNaN(d.getTime()));
  if (dates.length === 0) return null;

  dates.sort((a, b) => a.getTime() - b.getTime());
  return dates[0];
}
