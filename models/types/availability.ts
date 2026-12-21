import { Day } from './routine';
import { Person } from './friends';
import { FreeSpan } from './pokes';

// Home page: which friends are free right now?
export interface FreeNow {
  today: string;
  day: Day;
  nowMin: number;
  totalFriends: number;
  free: { person: Person; freeUntilMin: number; minutesLeft: number }[];
  later: { person: Person; freeFromMin: number }[];
  busyCount: number;
  hiddenCount: number;
  notSharedCount: number; // friends who keep their routine private from me (R4)
  noRoutineCount: number;
}

// "Find a time together": when are me and these friends all free?
export interface Together {
  date: string;
  day: Day;
  hidden: Person[];     // friends in Ghost Mode (left out)
  notShared: Person[];  // friends who keep their routine private from me (left out, R4)
  noRoutine: Person[];  // friends without a routine (left out)
  needsMyRoutine: boolean;
  people: Person[];     // friends that were searched
  slots: FreeSpan[];
}
