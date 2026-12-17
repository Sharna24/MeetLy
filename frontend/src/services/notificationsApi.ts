import { NotificationsOverview } from '../types/notifications';
import { api } from './api';

// After any change to an alert, tell the menu to refresh its number right away.
export const NOTIFICATIONS_CHANGED = 'notifications-changed';
const announce = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));

// All calls to the notifications part of the backend live here, so pages stay clean.
export async function getNotifications() {
  const r = await api.get<NotificationsOverview>('/notifications');
  return r.data;
}

// For the number on the menu: how many alerts I have not read.
export async function getUnreadCount() {
  const r = await api.get<{ unread: number }>('/notifications/summary');
  return r.data.unread;
}

export async function markRead(id: string) {
  await api.post(`/notifications/${id}/read`);
  announce();
}

export async function markAllRead() {
  await api.post('/notifications/read-all');
  announce();
}

export async function removeNotification(id: string) {
  await api.delete(`/notifications/${id}`);
  announce();
}

// Remove every alert I have already read.
export async function clearRead() {
  await api.delete('/notifications/read');
  announce();
}
