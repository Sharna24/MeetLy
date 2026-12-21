import { Day } from './routine';
import { Person } from './friends';

export type PokeStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';

// One poke as the backend sends it, from MY point of view.
export interface PokeView {
  id: string;
  other: Person;        // the friend on the other side
  iAmSender: boolean;
  motive: string;       // "Lunch?"
  date: string;         // "2026-12-14"
  day: Day;
  startMin: number;
  endMin: number;
  status: PokeStatus;
  proposedByMe: boolean; // true = I made the current time, so I wait for them
  round: number;         // how many times the time was changed
  expired: boolean;      // nobody answered before the start time
  finished: boolean;     // an agreed plan that has already happened
  updatedAt: string;
}

export interface PokesOverview {
  today: string;
  lastDay: string;
  needsMyAnswer: PokeView[];
  waitingForThem: PokeView[];
  upcoming: PokeView[];
  history: PokeView[];
}

// A stretch of time when both friends are free.
export interface FreeSpan {
  startMin: number;
  endMin: number;
}

export interface SharedFree {
  date: string;
  day: Day;
  slots: FreeSpan[];
}

// A chosen day and time.
export interface PickedTime {
  date: string;
  startMin: number;
  endMin: number;
}
