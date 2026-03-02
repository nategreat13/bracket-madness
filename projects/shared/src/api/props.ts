import type { PropBet, UserPropPick } from '../models/props';

export interface GetPropsResponse {
  props: PropBet[];
}

export interface SubmitPropPicksRequest {
  picks: UserPropPick[];
}

export interface SubmitPropPicksResponse {
  picks: UserPropPick[];
}
