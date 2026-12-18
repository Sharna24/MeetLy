import { ChatMessage, Conversation, Thread } from '../types/chat';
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
  return r.data.unread;
}

// The newest messages with one friend. Give `before` (a message id) to get older ones.
export async function getThread(friendId: string, before?: string) {
  const r = await api.get<Thread>(`/chat/with/${friendId}`, { params: before ? { before } : {} });
  return r.data;
}

export async function sendMessage(friendId: string, body: string) {
  const r = await api.post<ChatMessage>(`/chat/with/${friendId}`, { body });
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
