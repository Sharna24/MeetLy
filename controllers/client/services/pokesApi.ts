import { PickedTime, PokesOverview, SharedFree } from '../../../models/types/pokes';
import { api } from './api';

// After any change to a poke, tell the menu to refresh its number right away.
export const POKES_CHANGED = 'pokes-changed';
const announce = () => window.dispatchEvent(new Event(POKES_CHANGED));

// All calls to the pokes part of the backend live here, so pages stay clean.
export async function getPokes() {
  const r = await api.get<PokesOverview>('/pokes');
  return r.data;
}

// For the number on the menu: how many pokes wait for my answer.
export async function getPokeCount() {
  const r = await api.get<{ needsAnswer: number }>('/pokes/summary');
  return r.data.needsAnswer;
}

// When are me and this friend both free on this day?
export async function getSharedFree(friendId: string, date: string) {
  const r = await api.get<SharedFree>(`/pokes/free-with/${friendId}`, { params: { date } });
  return r.data;
}

export async function sendPoke(friendId: string, motive: string, time: PickedTime) {
  await api.post('/pokes', { friendId, motive, ...time });
  announce();
}

export async function acceptPoke(id: string) {
  await api.post(`/pokes/${id}/accept`);
  announce();
}

export async function rejectPoke(id: string) {
  await api.post(`/pokes/${id}/reject`);
  announce();
}

export async function counterPoke(id: string, time: PickedTime) {
  await api.post(`/pokes/${id}/counter`, time);
  announce();
}

export async function cancelPoke(id: string) {
  await api.delete(`/pokes/${id}`);
  announce();
}
