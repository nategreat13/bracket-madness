export type Region = 'East' | 'West' | 'South' | 'Midwest';
export type Round = 'R64' | 'R32' | 'S16' | 'E8' | 'F4' | 'CHAMPIONSHIP';

export interface Team {
  id: string;
  name: string;
  seed: number;
  region: Region;
}

export interface Game {
  id: string;
  round: Round;
  region: Region;
  topTeamId: string | null;
  bottomTeamId: string | null;
  winnerId: string | null;
  topScore: number | null;
  bottomScore: number | null;
  gameIndex: number;
}

export interface Tournament {
  id: string;
  year: number;
  teams: Record<string, Team>;
  games: Record<string, Game>;
  status: 'pre' | 'active' | 'complete';
}
