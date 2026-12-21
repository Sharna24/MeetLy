import { ChatMessage, Conversation, Thread } from '../../../models/types/chat';
import { api } from './api';

// Something about chat changed (a message came in, was read...). The menu listens and refreshes its number.
export const CHAT_CHANGED = 'chat-changed';
export const announceChat = () => window.dispatchEvent(new Event(CHAT_CHANGED));

export async function getConversations() {
  const r = await api.get<Conversation[]>('/chat/conversations');
  return r.data;
}

// For the number on the menu: unread messages from my friends.
export async function getChatUnread() {
  const r = await api.get<{ unread: number }>('/chat/unread');
  const g = await api.get<{ unread: number }>('/groups/unread').then((x) => x.data.unread, () => 0); // group chat adds to the same number
  return r.data.unread + g;
}

// The newest messages with one friend. Give `before` (a message id) to get older ones.
export async function getThread(friendId: string, before?: string) {
  const r = await api.get<Thread>(`/chat/with/${friendId}`, { params: before ? { before } : {} });
  return r.data;
}

export async function sendMessage(friendId: string, body: string, picture: File | null = null) {
  // With a picture the request is multipart/form-data; with only text it is plain JSON, like before.
  let payload: FormData | { body: string } = { body };
  if (picture) {
    const form = new FormData();
    if (body) form.append('body', body);
    form.append('image', picture);
    payload = form;
  }
  const r = await api.post<ChatMessage>(`/chat/with/${friendId}`, payload);
  return r.data;
}

// "I have read everything from this friend."
export async function markThreadRead(friendId: string) {
  await api.post(`/chat/with/${friendId}/read`);
  announceChat();
}

export async function deleteMessage(id: string) {
  await api.delete(`/chat/messages/${id}`);
}
