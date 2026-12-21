import { GroupPokeReply, GroupPokesOverview, GroupPokeView } from '../../../models/types/groupPokes';
import { api } from './api';

// All calls to the group pokes part of the backend (F18).
export async function getGroupPokes() {
  return (await api.get<GroupPokesOverview>('/group-pokes')).data;
}

export async function createGroupPoke(input: { friendIds: string[]; motive: string; date: string; startMin: number; endMin: number }) {
  return (await api.post<GroupPokeView>('/group-pokes', input)).data;
}

export async function replyGroupPoke(id: string, reply: GroupPokeReply) {
  return (await api.post<GroupPokeView>(`/group-pokes/${id}/reply`, reply)).data;
}

export async function confirmGroupPoke(id: string) {
  return (await api.post<GroupPokeView>(`/group-pokes/${id}/confirm`)).data;
}

export async function cancelGroupPoke(id: string) {
  return (await api.post<GroupPokeView>(`/group-pokes/${id}/cancel`)).data;
}
