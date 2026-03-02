import type { Award, AwardType } from "@madness/shared";
import type { UserBracket } from "@madness/shared";
import type { Game, Team } from "@madness/shared";

interface BracketWithUser {
  bracket: UserBracket;
  displayName: string;
}

export function calculateAwards(
  brackets: BracketWithUser[],
  games: Record<string, Game>,
  teams: Record<string, Team>
): Award[] {
  const awards: Award[] = [];

  // Worst Pick: User who picked a team to go furthest beyond where they actually went
  // Crystal Ball: User with the most correct upset picks
  // Homer: User who picked one team to win it all despite low seed
  // Chaos Agent: User with the most picks against higher seeds
  // Heartbreak: User whose champion pick lost earliest
  // Bandwagon: User who picked the most popular picks overall

  // TODO: Implement award calculations in Phase 6

  return awards;
}
