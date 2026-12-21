import { Person } from './friends';

// One row in the list of groups.
export interface GroupSummary {
  id: string;
  name: string;
  ownerId: string;
  memberCount: number;
  lastMessage: { id: string; body: string; senderId: string; senderName: string; createdAt: string } | null;
  unread: number;
}

export interface GroupMember extends Person {
  isOwner: boolean;
}

// A group and its people.
export interface GroupDetails {
  id: string;
  name: string;
  ownerId: string;
  iAmOwner: boolean;
  members: GroupMember[];
}

export interface GroupMessage {
  id: string;
  groupId: string;
  sender: Person;
  body: string;
  createdAt: string;
}

// The open group.
export interface GroupThread {
  group: { id: string; name: string; ownerId: string };
  hasMore: boolean; // are there older messages?
  messages: GroupMessage[]; // oldest first
}
