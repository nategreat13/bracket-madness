export type AwardType =
  | 'worst_pick'
  | 'homer'
  | 'chaos_agent'
  | 'heartbreak'
  | 'bandwagon'
  | 'crystal_ball';

export interface Award {
  type: AwardType;
  title: string;
  description: string;
  userId: string;
  detail: string;
}
