import { BadgeCategory, BadgeRequestItem, MostActiveOverview } from '../../../models/types/badges';
import { User } from '../../../models/types/user';
import { api } from './api';

// Admin: fetch most active users per category (comment, chat, post, overall) + recent requests.
export async function getMostActiveUsers() {
  const { data } = await api.get<MostActiveOverview>('/admin/badges/activity');
  return data;
}

// Admin: send a customizable badge request to a user.
export async function sendBadgeRequest(payload: {
  userId: string;
  title: string;
  category: BadgeCategory;
  reason?: string;
}) {
  const { data } = await api.post<BadgeRequestItem>('/admin/badges/requests', payload);
  return data;
}

// User: fetch pending badge requests offered to me.
export async function getMyBadgeRequests() {
  const { data } = await api.get<BadgeRequestItem[]>('/badges/requests');
  return data;
}

// User: accept a pending badge request (updates user.badgeTitle).
export async function acceptBadgeRequest(id: string) {
  const { data } = await api.post<{ request: BadgeRequestItem; user: User }>(`/badges/requests/${id}/accept`);
  return data;
}

// User: decline a pending badge request.
export async function declineBadgeRequest(id: string) {
  const { data } = await api.post<{ request: BadgeRequestItem }>(`/badges/requests/${id}/decline`);
  return data;
}
