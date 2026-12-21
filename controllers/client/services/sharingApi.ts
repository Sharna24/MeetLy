import { FriendRoutine, RoutineSharing } from '../../../models/types/sharing';
import { api } from './api';

// R4 Routine sharing: my settings, and a friend's routine as much as they share with me.
export async function getRoutineSharing() {
  const r = await api.get<RoutineSharing>('/users/me/routine-sharing');
  return r.data;
}

export async function saveRoutineSharing(data: Partial<RoutineSharing>) {
  const r = await api.patch<RoutineSharing>('/users/me/routine-sharing', data);
  return r.data;
}

// Fails with "This friend keeps their routine private" when they share nothing with me.
export async function getFriendRoutine(friendId: string) {
  const r = await api.get<FriendRoutine>(`/routine/friends/${friendId}`);
  return r.data;
}
