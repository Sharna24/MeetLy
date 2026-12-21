import { Person } from './friends';
import { Day } from './routine';

export type GroupPokeAnswer = 'pending' | 'yes' | 'no' | 'suggest';
export type GroupPokeStatus = 'open' | 'confirmed' | 'cancelled';

// One invited friend and their answer.
export interface GroupPokeInvitee {
  person: Person;
  answer: GroupPokeAnswer;
  note: string | null;
  suggestDate: string | null; // only for "suggest"
  suggestStartMin: number | null;
  suggestEndMin: number | null;
  respondedAt: string | null;
}

export interface GroupPokeView {
  id: string;
  organizer: Person;
  iAmOrganizer: boolean;
  motive: string;
  date: string; // "2026-12-23"
  day: Day;
  startMin: number;
  endMin: number;
  status: GroupPokeStatus;
  expired: boolean;  // still open, but the start time has passed
  finished: boolean; // confirmed, and already over
  myAnswer: GroupPokeAnswer | null; // null = I made it
  counts: { yes: number; no: number; suggest: number; pending: number };
  invitees: GroupPokeInvitee[];
}

export interface GroupPokesOverview {
  today: string;
  lastDay: string;
  pokes: GroupPokeView[];
}

export interface GroupPokeReply {
  answer: 'yes' | 'no' | 'suggest';
  note?: string;
  date?: string;
  startMin?: number;
  endMin?: number;
}
