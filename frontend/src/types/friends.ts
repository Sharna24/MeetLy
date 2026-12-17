// The part of a person that other students can see (same shape the backend sends).
export interface Person {
  id: string;
  name: string | null;
  email: string;
  department: string | null;
  avatarUrl: string | null;
  role: 'student' | 'faculty' | 'admin';
  ghostMode?: boolean;
}

export type Relation = 'none' | 'friends' | 'request_sent' | 'request_received';

// One search result: a person plus how they are related to me.
export interface SearchResult extends Person {
  relation: Relation;
  linkId: string | null; // the id of the request or friendship, if there is one
}

export interface FriendRow {
  friendshipId: string;
  since: string | null;
  user: Person;
}

export interface RequestRow {
  id: string;
  createdAt: string;
  user: Person;
}

export interface FriendsOverview {
  friends: FriendRow[];
  incoming: RequestRow[]; // requests I received
  outgoing: RequestRow[]; // requests I sent
}
