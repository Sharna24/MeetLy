import { FreeNow, Together } from '../../../models/types/availability';
import { api } from './api';

// Home page: which friends are free right now?
export async function getFreeNow() {
  const r = await api.get<FreeNow>('/availability/now');
  return r.data;
}

// When are me and these friends all free on this day?
export async function getTogether(friendIds: string[], date: string) {
  const r = await api.get<Together>('/availability/together', { params: { friendIds: friendIds.join(','), date } });
  return r.data;
}
