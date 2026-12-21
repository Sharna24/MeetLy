import { GroupDetails, GroupMessage, GroupSummary, GroupThread } from '../../../models/types/groups';
import { api } from './api';

// All calls to the group chat part of the backend (F18).
export async function getGroups() {
  return (await api.get<GroupSummary[]>('/groups')).data;
}

export async function createGroup(name: string, memberIds: string[]) {
  return (await api.post<GroupDetails>('/groups', { name, memberIds })).data;
}

export async function getGroup(id: string) {
  return (await api.get<GroupDetails>(`/groups/${id}`)).data;
}

export async function renameGroup(id: string, name: string) {
  return (await api.patch<GroupDetails>(`/groups/${id}`, { name })).data;
}

export async function deleteGroup(id: string) {
  await api.delete(`/groups/${id}`);
}

export async function addGroupMembers(id: string, userIds: string[]) {
  return (await api.post<GroupDetails>(`/groups/${id}/members`, { userIds })).data;
}

export async function removeGroupMember(id: string, userId: string) {
  return (await api.delete<GroupDetails>(`/groups/${id}/members/${userId}`)).data;
}

export async function leaveGroup(id: string) {
  await api.post(`/groups/${id}/leave`);
}

// The newest messages. Give `before` (a message id) to get older ones.
export async function getGroupThread(id: string, before?: string) {
  return (await api.get<GroupThread>(`/groups/${id}/messages`, { params: before ? { before } : {} })).data;
}

export async function sendGroupMessage(id: string, body: string) {
  return (await api.post<GroupMessage>(`/groups/${id}/messages`, { body })).data;
}

export async function markGroupRead(id: string) {
  await api.post(`/groups/${id}/read`);
}

export async function deleteGroupMessage(id: string, messageId: string) {
  await api.delete(`/groups/${id}/messages/${messageId}`);
}
