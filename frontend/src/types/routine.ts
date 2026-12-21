export type Day = 'SAT' | 'SUN' | 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI';
export type EntryType = 'class' | 'lab' | 'office_hours' | 'other';

// One meeting of one class on one day (same shape the backend sends).
export interface RoutineEntry {
  id: string;
  semester: string;
  courseCode: string;
  section: string | null;
  faculty: string | null;
  room: string | null;
  type: EntryType;
  dayOfWeek: Day;
  startMin: number; // minutes after midnight: 8:00 am = 480
  endMin: number;
}

export interface FreeSlot {
  day: Day;
  startMin: number;
  endMin: number;
}

export interface FreeTimeResponse {
  semester: string;
  dayStartMin: number;
  dayEndMin: number;
  minFreeMinutes: number;
  slots: FreeSlot[];
}

// What we send when adding a class (it can meet on several days).
export interface NewEntry {
  courseCode: string;
  section?: string;
  faculty?: string;
  room?: string;
  type: EntryType;
  days: Day[];
  startMin: number;
  endMin: number;
}
// ---- Import from a PDF or picture ----
export interface ImportedClass {
  courseCode: string;
  section: string | null;
  faculty: string | null;
  room: string | null;
  type: 'class' | 'lab';
  days: Day[];
  startMin: number;
  endMin: number;
  conflict: string | null; // set when it overlaps a class already in the routine
}

export interface ImportPreview {
  source: 'pdf' | 'image';
  session: string | null;
  classes: ImportedClass[];
  warnings: string[];
}

// ---- F6: Faculty availability with room number ----
export type FacultySlotKind = 'office_hours' | 'gap';
export type RoomSource = 'office_hours' | 'office' | 'prev_class' | 'next_class' | null;

export interface AdjacentClass {
  courseCode: string;
  room: string | null;
  startMin?: number;
  endMin?: number;
}

export interface FacultyAvailableSlot {
  day: Day;
  startMin: number;
  endMin: number;
  facultyStartMin: number;
  facultyEndMin: number;
  kind: FacultySlotKind;
  room: string | null;
  roomSource: RoomSource;
  courseCode: string | null;
  prevClass: AdjacentClass | null;
  nextClass: AdjacentClass | null;
}

export interface FacultyFreeNow {
  kind: FacultySlotKind;
  room: string | null;
  roomSource: RoomSource;
  untilMin: number;
  minutesLeft: number;
  courseCode: string | null;
}

export interface FacultyAvailabilityItem {
  id: string;
  source: 'verified' | 'schedule_import';
  name: string | null;
  email: string | null;
  initial: string | null;
  designation: string | null;
  department: string | null;
  avatarUrl: string | null;
  officeRoom: string | null;
  notes: string | null;
  freeNow: FacultyFreeNow | null;
  slots: FacultyAvailableSlot[];
}

export interface FacultyAvailabilityResponse {
  semester: string;
  today: string;
  day: Day;
  nowMin: number;
  dayStartMin: number;
  dayEndMin: number;
  minFreeMinutes: number;
  studentHasRoutine: boolean;
  myFreeSlots: FreeSlot[];
  departments: string[];
  hiddenCount: number;
  noRoutineCount: number;
  totalMatched: number;
  limit: number;
  offset: number;
  freeNowCount: number;
  freeNowFaculty: FacultyAvailabilityItem[];
  faculty: FacultyAvailabilityItem[];
}

export interface FacultyAvailabilityParams {
  day?: Day;
  department?: string;
  q?: string;
  onlyOfficeHours?: boolean;
  matchMine?: boolean;
  limit?: number;
  offset?: number;
}
