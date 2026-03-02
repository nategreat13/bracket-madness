import type { Group } from '../models/group';
import type { User } from '../models/user';

export interface CreateGroupRequest {
  name: string;
  tournamentId: string;
}

export interface CreateGroupResponse {
  group: Group;
}

export interface GetGroupResponse {
  group: Group;
}

export interface ListGroupsResponse {
  groups: Group[];
}

export interface JoinGroupRequest {
  inviteCode: string;
}

export interface JoinGroupResponse {
  group: Group;
}

export interface UpdateGroupRequest {
  name?: string;
  scoringMatrix?: Group['scoringMatrix'];
  surePickConfig?: Group['surePickConfig'];
  repickConfig?: Group['repickConfig'];
  enabledProps?: string[];
  propPointValues?: Record<string, number>;
}

export interface GroupMembersResponse {
  members: User[];
}
