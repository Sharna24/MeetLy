import { User } from '../../../models/types/user';
import { api } from './api';

// My privacy settings (currently just Ghost Mode).
export async function getPrivacy() {
  const { data } = await api.get<{ ghostMode: boolean }>('/users/me/privacy');
  return data;
}

// Turn Ghost Mode on or off. Returns the updated user so the app stays in sync.
export async function updatePrivacy(ghostMode: boolean) {
  const { data } = await api.patch<User>('/users/me/privacy', { ghostMode });
  return data;
}
