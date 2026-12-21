import { FriendsOverview, SearchResult } from '../../../models/types/friends';
import { api } from './api';

// All calls to the friends part of the backend live here, so pages stay clean.
export async function getFriends() {
  const r = await api.get<FriendsOverview>('/friends');
  return r.data;
}

export async function searchPeople(q: string) {
  const r = await api.get<{ people: SearchResult[] }>('/friends/search', { params: { q } });
  return r.data.people;
}

export async function sendRequest(userId: string) {
  await api.post('/friends/requests', { userId });
}

export async function acceptRequest(id: string) {
  await api.post(`/friends/requests/${id}/accept`);
}

// Decline (if it was sent to me) or cancel (if I sent it).
export async function removeRequest(id: string) {
  await api.delete(`/friends/requests/${id}`);
}

export async function unfriend(friendshipId: string) {
  await api.delete(`/friends/${friendshipId}`);
}
