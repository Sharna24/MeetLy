import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { dayOfDate, nowInZone } from '../../backend/src/common/dates';
import { intersect, Span, subtract } from '../../backend/src/common/slots';
import { rangesOverlap } from '../../backend/src/common/time';
import { POKE_TIMEZONE } from '../../backend/src/config/poke.config';
import { DAYS, DAY_END_MIN, DAY_START_MIN, Day, EntryType, MIN_FREE_MIN } from '../../backend/src/config/routine.config';
import { FacultyAvailabilityQueryDto } from '../../models/dtos/faculty-availability-query.dto';
import { FacultyProfile } from '../../models/entities/faculty-profile.entity';
import { FacultyScheduleEntry } from '../../models/entities/faculty-schedule-entry.entity';
import { RoutineEntry } from '../../models/entities/routine-entry.entity';
import { User } from '../../models/entities/user.entity';
import { RoutineService } from './routine.service';

export interface FreeSlot {
  day: Day;
  startMin: number;
  endMin: number;
}

export type FacultySlotKind = 'office_hours' | 'gap';
export type RoomSource = 'office_hours' | 'office' | 'prev_class' | 'next_class' | null;

export interface AdjacentClass {
  courseCode: string;
  room: string | null;
  startMin?: number;
  endMin?: number;
}

export interface FacultyWindow {
  day: Day;
  startMin: number;
  endMin: number;
  kind: FacultySlotKind;
  room: string | null;
  roomSource: RoomSource;
  courseCode: string | null;
  prevClass: AdjacentClass | null;
  nextClass: AdjacentClass | null;
}

export interface FacultyAvailableSlot extends FacultyWindow {
  facultyStartMin: number;
  facultyEndMin: number;
}

export interface FacultyFreeNow {
  kind: FacultySlotKind;
  room: string | null;
  roomSource: RoomSource;
  untilMin: number;
  minutesLeft: number;
  courseCode: string | null;
}

interface Busy {
  dayOfWeek: Day;
  startMin: number;
  endMin: number;
}

export interface FacultyEntryInput extends Busy {
  type: EntryType;
  room: string | null;
  courseCode: string;
}

// The heart of Meetly: given the busy times, find the gaps.
// It is a plain function (no database), so it is easy to test.
export function computeFreeSlots(
  busy: Busy[],
  dayStart = DAY_START_MIN,
  dayEnd = DAY_END_MIN,
  minFree = MIN_FREE_MIN,
): FreeSlot[] {
  const slots: FreeSlot[] = [];

  for (const day of DAYS) {
    const today = busy.filter((b) => b.dayOfWeek === day).sort((a, b) => a.startMin - b.startMin);
    let cursor = dayStart; // "everything before this point is already accounted for"

    for (const b of today) {
      const gapEnd = Math.min(b.startMin, dayEnd);
      if (gapEnd - cursor >= minFree) slots.push({ day, startMin: cursor, endMin: gapEnd });
      cursor = Math.max(cursor, b.endMin); // max() handles classes that overlap each other
    }

    if (dayEnd - cursor >= minFree) slots.push({ day, startMin: cursor, endMin: dayEnd });
  }
  return slots;
}

// Build a faculty member's full available windows for the week (or one day):
//   - explicit `office_hours` entries are available (labeled 'office_hours')
//   - open gaps between classes/labs/other are also available (labeled 'gap')
// Office hours are subtracted from raw gaps so the same minute is never listed twice.
export function computeFacultyWindows(
  entries: FacultyEntryInput[],
  officeRoom: string | null,
  options?: { day?: Day; dayStart?: number; dayEnd?: number; minFree?: number; onlyOfficeHours?: boolean },
): FacultyWindow[] {
  const dayStart = options?.dayStart ?? DAY_START_MIN;
  const dayEnd = options?.dayEnd ?? DAY_END_MIN;
  const minFree = options?.minFree ?? MIN_FREE_MIN;
  const onlyOfficeHours = options?.onlyOfficeHours === true;
  const targetDays: readonly Day[] = options?.day ? [options.day] : DAYS;

  const normalizedOffice = officeRoom?.trim() || null;
  const windows: FacultyWindow[] = [];

  for (const day of targetDays) {
    const today = entries
      .filter((e) => e.dayOfWeek === day)
      .sort((a, b) => a.startMin - b.startMin);

    const officeHours = today.filter((e) => e.type === 'office_hours');
    const busy = today.filter((e) => e.type !== 'office_hours');
    const teaching = busy.filter((e) => e.type === 'class' || e.type === 'lab');

    for (const oh of officeHours) {
      const entryRoom = oh.room?.trim() || null;
      const room = entryRoom ?? normalizedOffice;
      const roomSource: RoomSource = entryRoom ? 'office_hours' : normalizedOffice ? 'office' : null;
      windows.push({
        day,
        startMin: oh.startMin,
        endMin: oh.endMin,
        kind: 'office_hours',
        room,
        roomSource,
        courseCode: oh.courseCode || null,
        prevClass: null,
        nextClass: null,
      });
    }

    if (!onlyOfficeHours) {
      const rawGaps = computeFreeSlots(busy, dayStart, dayEnd, minFree).filter((s) => s.day === day);
      const remainingGaps = subtract(rawGaps, officeHours).filter((g) => g.endMin - g.startMin >= minFree);

      for (const gap of remainingGaps) {
        const prev = [...teaching]
          .filter((c) => c.endMin <= gap.startMin)
          .sort((a, b) => b.endMin - a.endMin)[0] ?? null;
        const next = teaching
          .filter((c) => c.startMin >= gap.endMin)
          .sort((a, b) => a.startMin - b.startMin)[0] ?? null;

        const prevRoom = prev?.room?.trim() || null;
        const nextRoom = next?.room?.trim() || null;
        const room = normalizedOffice ?? prevRoom ?? nextRoom ?? null;
        const roomSource: RoomSource = normalizedOffice
          ? 'office'
          : prevRoom
            ? 'prev_class'
            : nextRoom
              ? 'next_class'
              : null;

        windows.push({
          day,
          startMin: gap.startMin,
          endMin: gap.endMin,
          kind: 'gap',
          room,
          roomSource,
          courseCode: null,
          prevClass: prev ? { courseCode: prev.courseCode, room: prevRoom, endMin: prev.endMin } : null,
          nextClass: next ? { courseCode: next.courseCode, room: nextRoom, startMin: next.startMin } : null,
        });
      }
    }
  }

  return windows.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.startMin - b.startMin);
}

// Intersect a faculty member's available windows with a student's free slots.
export function computeFacultyAvailabilitySlots(
  entries: FacultyEntryInput[],
  officeRoom: string | null,
  studentFreeSlots: FreeSlot[],
  options?: { day?: Day; dayStart?: number; dayEnd?: number; minFree?: number; onlyOfficeHours?: boolean },
): FacultyAvailableSlot[] {
  const minFree = options?.minFree ?? MIN_FREE_MIN;
  const windows = computeFacultyWindows(entries, officeRoom, options);
  const out: FacultyAvailableSlot[] = [];

  for (const w of windows) {
    const myToday: Span[] = studentFreeSlots
      .filter((s) => s.day === w.day)
      .map((s) => ({ startMin: s.startMin, endMin: s.endMin }));

    const overlaps = intersect([{ startMin: w.startMin, endMin: w.endMin }], myToday)
      .filter((o) => o.endMin - o.startMin >= minFree);

    for (const o of overlaps) {
      out.push({
        ...w,
        startMin: o.startMin,
        endMin: o.endMin,
        facultyStartMin: w.startMin,
        facultyEndMin: w.endMin,
      });
    }
  }

  return out.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.startMin - b.startMin);
}

@Injectable()
export class FreeTimeService {
  constructor(
    private readonly routine: RoutineService,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(RoutineEntry) private readonly entriesRepo: Repository<RoutineEntry>,
    @InjectRepository(FacultyProfile) private readonly profilesRepo: Repository<FacultyProfile>,
    @InjectRepository(FacultyScheduleEntry) private readonly importedRepo: Repository<FacultyScheduleEntry>,
  ) {}

  async forUser(userId: string) {
    const entries = await this.routine.list(userId);
    return {
      semester: this.routine.semester,
      dayStartMin: DAY_START_MIN,
      dayEndMin: DAY_END_MIN,
      minFreeMinutes: MIN_FREE_MIN,
      slots: computeFreeSlots(entries),
    };
  }

  // R4: a friend's week, cut down to what they chose to share (VisibilityService decides "access").
  async sharedView(ownerId: string, access: 'busy' | 'details') {
    const entries = await this.routine.list(ownerId);
    return {
      semester: this.routine.semester,
      access,
      dayStartMin: DAY_START_MIN,
      dayEndMin: DAY_END_MIN,
      // Always: just the busy times, with no course, room or section.
      busy: entries.map((e) => ({ dayOfWeek: e.dayOfWeek, startMin: e.startMin, endMin: e.endMin })),
      // Only when they chose "show class details".
      entries: access === 'details'
        ? entries.map(({ id, courseCode, section, faculty, room, type, dayOfWeek, startMin, endMin }) =>
            ({ id, courseCode, section, faculty, room, type, dayOfWeek, startMin, endMin }))
        : [],
      slots: computeFreeSlots(entries),
    };
  }

  // F6: Find verified, active, non-ghost faculty AND faculty from the imported BRACU schedule
  // who are free during the caller's free slots, along with office hours and room numbers.
  async facultyAvailability(userId: string, query: FacultyAvailabilityQueryDto = {}) {
    const semester = this.routine.semester;
    const now = nowInZone(POKE_TIMEZONE);
    const todayDay = dayOfDate(now.date);

    const myEntries = await this.routine.list(userId);
    const studentHasRoutine = myEntries.length > 0;
    const myAllFreeSlots = computeFreeSlots(myEntries);
    const myFreeSlots = query.day
      ? myAllFreeSlots.filter((s) => s.day === query.day)
      : myAllFreeSlots;

    const matchMine = query.matchMine !== false;
    const limit = query.limit ?? 60;
    const offset = query.offset ?? 0;
    const fullDaySlots: FreeSlot[] = DAYS.map((day) => ({
      day,
      startMin: DAY_START_MIN,
      endMin: DAY_END_MIN,
    }));
    const compareSlots = matchMine ? myAllFreeSlots : fullDaySlots;

    // 1. Load verified, active faculty user accounts (exclude blocked and unverified).
    const verifiedFaculty = await this.users.find({
      where: { role: 'faculty', isVerified: true, status: 'active' },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        department: true,
        studentId: true,
        officeRoom: true,
        ghostMode: true,
      },
    });

    const hiddenUsers = verifiedFaculty.filter((f) => f.ghostMode === true);
    const hiddenCount = hiddenUsers.length;
    const hiddenInitials = new Set(
      hiddenUsers
        .map((f) => f.studentId?.trim().toUpperCase())
        .filter((x): x is string => Boolean(x)),
    );
    const visibleFaculty = verifiedFaculty.filter((f) => f.ghostMode !== true);

    // 2. Load personal routine entries, imported directory profiles, and imported schedule entries.
    const [personalRows, profileRows, importedRows] = await Promise.all([
      visibleFaculty.length > 0
        ? this.entriesRepo.find({
            where: { userId: In(visibleFaculty.map((f) => f.id)), semester },
          })
        : Promise.resolve([]),
      this.profilesRepo.find(),
      this.importedRepo.find({ where: { semester } }),
    ]);

    const entriesByUser = new Map<string, RoutineEntry[]>();
    for (const e of personalRows) {
      const list = entriesByUser.get(e.userId);
      if (list) list.push(e);
      else entriesByUser.set(e.userId, [e]);
    }

    const profileByInitial = new Map<string, FacultyProfile>();
    for (const p of profileRows) {
      profileByInitial.set(p.initial.toUpperCase(), p);
    }

    const importedByInitial = new Map<string, FacultyScheduleEntry[]>();
    for (const e of importedRows) {
      const init = e.initial.toUpperCase();
      const list = importedByInitial.get(init);
      if (list) list.push(e);
      else importedByInitial.set(init, [e]);
    }

    // 3. Build unified faculty candidates: verified accounts override imported classes for the same initial.
    type Candidate = {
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
      entries: FacultyEntryInput[];
    };

    const handledInitials = new Set<string>();
    const candidates: Candidate[] = [];
    let noRoutineCount = 0;

    for (const fac of visibleFaculty) {
      const initial = fac.studentId?.trim().toUpperCase() || null;
      if (initial) handledInitials.add(initial);

      const personal = entriesByUser.get(fac.id) ?? [];
      const imported = initial ? (importedByInitial.get(initial) ?? []) : [];
      const profile = initial ? profileByInitial.get(initial) : undefined;

      let mergedEntries: FacultyEntryInput[];
      if (personal.length > 0) {
        mergedEntries = [...personal];
        // If faculty hasn't entered their own office hours, include imported consultation slots that don't clash.
        const hasPersonalOh = personal.some((e) => e.type === 'office_hours');
        if (!hasPersonalOh) {
          for (const imp of imported) {
            if (imp.type !== 'office_hours') continue;
            const clashes = personal.some(
              (p) => p.dayOfWeek === imp.dayOfWeek && rangesOverlap(p.startMin, p.endMin, imp.startMin, imp.endMin),
            );
            if (!clashes) mergedEntries.push(imp);
          }
        }
      } else {
        mergedEntries = imported;
      }

      if (mergedEntries.length === 0) {
        noRoutineCount++;
        continue;
      }

      candidates.push({
        id: fac.id,
        source: 'verified',
        name: fac.name ?? profile?.name ?? initial,
        email: fac.email ?? profile?.email ?? null,
        initial,
        designation: profile?.designation ?? null,
        department: fac.department ?? profile?.department ?? null,
        avatarUrl: fac.avatarUrl,
        officeRoom: fac.officeRoom ?? profile?.officeRoom ?? null,
        notes: profile?.notes ?? null,
        entries: mergedEntries,
      });
    }

    for (const [initial, imported] of importedByInitial) {
      if (hiddenInitials.has(initial) || handledInitials.has(initial)) continue;
      if (imported.length === 0) continue;
      const profile = profileByInitial.get(initial);
      candidates.push({
        id: `import:${initial}`,
        source: 'schedule_import',
        name: profile?.name ?? initial,
        email: profile?.email ?? null,
        initial,
        designation: profile?.designation ?? null,
        department: profile?.department ?? null,
        avatarUrl: null,
        officeRoom: profile?.officeRoom ?? null,
        notes: profile?.notes ?? null,
        entries: imported,
      });
    }

    const departments = Array.from(
      new Set(candidates.map((c) => c.department?.trim()).filter((d): d is string => Boolean(d))),
    ).sort((a, b) => a.localeCompare(b));

    const deptNeedle = query.department?.toLowerCase() || '';
    const qNeedle = query.q?.toLowerCase() || '';

    const facultyList: {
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
    }[] = [];

    for (const c of candidates) {
      if (deptNeedle && (c.department ?? '').toLowerCase() !== deptNeedle) continue;

      if (qNeedle) {
        const matchesMeta =
          (c.name ?? '').toLowerCase().includes(qNeedle) ||
          (c.email ?? '').toLowerCase().includes(qNeedle) ||
          (c.initial ?? '').toLowerCase().includes(qNeedle) ||
          (c.designation ?? '').toLowerCase().includes(qNeedle) ||
          (c.department ?? '').toLowerCase().includes(qNeedle) ||
          (c.officeRoom ?? '').toLowerCase().includes(qNeedle);
        const matchesEntry = c.entries.some(
          (e) =>
            e.courseCode.toLowerCase().includes(qNeedle) ||
            (e.room ?? '').toLowerCase().includes(qNeedle),
        );
        if (!matchesMeta && !matchesEntry) continue;
      }

      const todayWindows = computeFacultyWindows(c.entries, c.officeRoom, { day: todayDay });
      const activeWindow = todayWindows.find((w) => w.startMin <= now.minutes && now.minutes < w.endMin);
      const freeNow: FacultyFreeNow | null = activeWindow
        ? {
            kind: activeWindow.kind,
            room: activeWindow.room,
            roomSource: activeWindow.roomSource,
            untilMin: activeWindow.endMin,
            minutesLeft: activeWindow.endMin - now.minutes,
            courseCode: activeWindow.courseCode,
          }
        : null;

      const slots = computeFacultyAvailabilitySlots(c.entries, c.officeRoom, compareSlots, {
        day: query.day,
        onlyOfficeHours: query.onlyOfficeHours,
      });

      if (slots.length === 0) continue;

      facultyList.push({
        id: c.id,
        source: c.source,
        name: c.name,
        email: c.email,
        initial: c.initial,
        designation: c.designation,
        department: c.department,
        avatarUrl: c.avatarUrl,
        officeRoom: c.officeRoom,
        notes: c.notes,
        freeNow,
        slots,
      });
    }

    // Sort: free right now first, then faculty with office hours, then verified accounts, then alphabetically.
    facultyList.sort((a, b) => {
      const aNow = a.freeNow ? 1 : 0;
      const bNow = b.freeNow ? 1 : 0;
      if (aNow !== bNow) return bNow - aNow;
      const aOh = a.slots.some((s) => s.kind === 'office_hours') ? 1 : 0;
      const bOh = b.slots.some((s) => s.kind === 'office_hours') ? 1 : 0;
      if (aOh !== bOh) return bOh - aOh;
      const aVer = a.source === 'verified' ? 1 : 0;
      const bVer = b.source === 'verified' ? 1 : 0;
      if (aVer !== bVer) return bVer - aVer;
      return (a.name || a.initial || a.email || '').localeCompare(b.name || b.initial || b.email || '');
    });

    const totalMatched = facultyList.length;
    const freeNowAll = facultyList.filter((f) => f.freeNow !== null);
    const freeNowCount = freeNowAll.length;
    const freeNowFaculty = freeNowAll.slice(0, 12);
    const pagedFaculty = facultyList.slice(offset, offset + limit);

    return {
      semester,
      today: now.date,
      day: todayDay,
      nowMin: now.minutes,
      dayStartMin: DAY_START_MIN,
      dayEndMin: DAY_END_MIN,
      minFreeMinutes: MIN_FREE_MIN,
      studentHasRoutine,
      myFreeSlots,
      departments,
      hiddenCount,
      noRoutineCount,
      totalMatched,
      limit,
      offset,
      freeNowCount,
      freeNowFaculty,
      faculty: pagedFaculty,
    };
  }
}