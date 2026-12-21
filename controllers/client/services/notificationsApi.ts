import { NotificationsOverview } from '../../../models/types/notifications';
import { api } from './api';

// Separate events so user notification badges and the admin bell never cross-refresh.
export const NOTIFICATIONS_CHANGED = 'notifications-changed';
export const ADMIN_NOTIFICATIONS_CHANGED = 'admin-notifications-changed';
const announce = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
const announceAdmin = () => window.dispatchEvent(new Event(ADMIN_NOTIFICATIONS_CHANGED));

// ------------------------------------------------------------ user notifications

export async function getNotifications() {
  const r = await api.get<NotificationsOverview>('/notifications');
  return r.data;
}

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

export async function clearRead() {
  await api.delete('/notifications/read');
  announce();
}

// ----------------------------------------------------------- admin notifications

export async function getAdminNotifications() {
  const r = await api.get<NotificationsOverview>('/admin/notifications');
  return r.data;
}

export async function getAdminUnreadCount() {
  const r = await api.get<{ unread: number }>('/admin/notifications/summary');
  return r.data.unread;
}

export async function markAdminRead(id: string) {
  await api.post(`/admin/notifications/${id}/read`);
  announceAdmin();
}

export async function markAllAdminRead() {
  await api.post('/admin/notifications/read-all');
  announceAdmin();
}

export async function removeAdminNotification(id: string) {
  await api.delete(`/admin/notifications/${id}`);
  announceAdmin();
}

export async function clearAdminRead() {
  await api.delete('/admin/notifications/read');
  announceAdmin();
}
