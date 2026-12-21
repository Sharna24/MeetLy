import { Person } from './friends';

// One message, as the backend sends it. "Mine" = senderId equals my id.
export interface ChatMessage {
  id: string;
  senderId: string;
  receiverId: string;
  body: string;
  createdAt: string;
  read: boolean; // for my own messages: has my friend opened the chat?
  imageUrl: string | null; // a path like /chat/messages/ID/image; show it with <ChatPicture>
}

// One row in the list on the left.
export interface Conversation {
  friend: Person;
  lastMessage: ChatMessage | null;
  unread: number;
}

// The open conversation.
export interface Thread {
  friend: Person;
  hasMore: boolean; // are there older messages?
  messages: ChatMessage[]; // oldest first
}
