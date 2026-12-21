import { Person } from './friends';
import { Day, EntryType, FreeSlot } from './routine';

// R4 Routine sharing (same shapes the backend sends).
export type RoutineVisibility = 'friends' | 'selected' | 'nobody';
export type RoutineDetail = 'details' | 'busy';

// My settings: who sees my routine, and how much of it.
export interface RoutineSharing {
  visibility: RoutineVisibility;
  detail: RoutineDetail;
  friendIds: string[]; // used when visibility is "selected"
}

// A friend's routine, cut down to what they share with me.
export interface FriendRoutine {
  person: Person;
  semester: string;
  access: 'busy' | 'details';
  dayStartMin: number;
  dayEndMin: number;
  busy: { dayOfWeek: Day; startMin: number; endMin: number }[];
  entries: {
    id: string;
    courseCode: string;
    section: string | null;
    faculty: string | null;
    room: string | null;
    type: EntryType;
    dayOfWeek: Day;
    startMin: number;
    endMin: number;
  }[]; // empty unless they share class details
  slots: FreeSlot[];
}
