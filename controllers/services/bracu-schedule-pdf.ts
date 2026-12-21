import { DAYS, Day, EntryType } from '../../backend/src/config/routine.config';

export interface ParsedFacultyEntry {
  initial: string;
  courseCode: string;
  section: string | null;
  room: string | null;
  type: EntryType;
  dayOfWeek: Day;
  startMin: number;
  endMin: number;
}

export interface ParsedFacultyProfile {
  initial: string;
  department: string | null;
}

export interface ParsedBracuSchedule {
  entries: ParsedFacultyEntry[];
  profiles: ParsedFacultyProfile[];
  stats: {
    pages: number;
    rowsScanned: number;
    rowsWithFaculty: number;
    uniqueEntries: number;
    uniqueFaculty: number;
  };
}

const DAY_MAP: Record<string, Day> = {
  SAT: 'SAT', SATURDAY: 'SAT',
  SUN: 'SUN', SUNDAY: 'SUN',
  MON: 'MON', MONDAY: 'MON',
  TUE: 'TUE', TUESDAY: 'TUE',
  WED: 'WED', WEDNESDAY: 'WED',
  THU: 'THU', THURSDAY: 'THU',
  FRI: 'FRI', FRIDAY: 'FRI',
};

// "02:00 PM" or "2:00PM" -> 840
export function parseClockTime(raw: string): number | null {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})\s*([AP]M)$/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const suffix = m[3].toUpperCase();
  if (h < 1 || h > 12 || min < 0 || min > 59) return null;
  if (suffix === 'AM') {
    if (h === 12) h = 0;
  } else if (h !== 12) {
    h += 12;
  }
  return h * 60 + min;
}

// Handles simple rooms ("12B-23C") and per-day mappings
// ("SUN 2:00PM: 07A-08C; TUE 2:00PM: 09G-31T").
export function resolveRoomForDay(rawRoom: string, day: Day, startMin?: number): string | null {
  const text = rawRoom.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (!text.includes(';')) {
    return text.slice(0, 30).toUpperCase();
  }

  const parts = text.split(';').map((p) => p.trim()).filter(Boolean);
  const candidates: { time: number | null; room: string }[] = [];

  for (const part of parts) {
    const m = part.match(/^([A-Z]{3,9})\s*(?:(\d{1,2}:\d{2}\s*[AP]M))?\s*:\s*(.+)$/i);
    if (!m) continue;
    const partDay = DAY_MAP[m[1].toUpperCase()];
    if (partDay !== day) continue;
    candidates.push({
      time: m[2] ? parseClockTime(m[2]) : null,
      room: m[3].trim().slice(0, 30).toUpperCase(),
    });
  }

  if (candidates.length === 1) return candidates[0].room;
  if (candidates.length > 1 && startMin !== undefined) {
    const exact = candidates.find((c) => c.time === startMin);
    if (exact) return exact.room;
  }
  return candidates[0]?.room ?? text.slice(0, 30).toUpperCase();
}

export function splitFacultyInitials(raw: string): string[] {
  return raw
    .split(/[,;/|&+]+/)
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^[A-Z][A-Z0-9._-]{1,19}$/.test(s));
}

export function inferEntryType(courseCode: string, room: string | null, startMin: number, endMin: number): EntryType {
  if (endMin - startMin >= 150) return 'lab';
  if (/L$/i.test(courseCode) && endMin - startMin >= 110) return 'lab';
  if (room && /L$/i.test(room) && endMin - startMin >= 110) return 'lab';
  return 'class';
}

// Parse the official BRACU class schedule PDF (columns: SL, Course, Faculty, Section, Day, Start Time, End Time, Room).
export async function parseBracuSchedulePdf(buffer: Buffer): Promise<ParsedBracuSchedule> {
  // Use the legacy build so pdfjs works cleanly under Node without a browser DOM.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
  const data = new Uint8Array(buffer);
  const doc = await pdfjs.getDocument({ data, verbosity: 0, disableFontFace: true }).promise;

  const seen = new Set<string>();
  const entries: ParsedFacultyEntry[] = [];
  const deptCounts = new Map<string, Map<string, number>>();
  let rowsScanned = 0;
  let rowsWithFaculty = 0;

  // Default column boundaries based on BRACU's Fall 2026 PDF; overridden if a header row is found.
  let bounds = { course: 45, faculty: 105, section: 165, day: 215, start: 275, end: 340, room: 400 };

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();

    const rows = new Map<number, { x: number; s: string }[]>();
    for (const item of tc.items as { str?: string; transform: number[] }[]) {
      const s = (item.str ?? '').trim();
      if (!s) continue;
      const x = item.transform[4];
      const y = Math.round(item.transform[5] / 3) * 3;
      const list = rows.get(y);
      if (list) list.push({ x, s });
      else rows.set(y, [{ x, s }]);
    }

    for (const cols of rows.values()) {
      cols.sort((a, b) => a.x - b.x);
      const first = cols[0].s;

      // Detect header row to calibrate column x positions dynamically.
      if (first === 'SL' && cols.some((c) => c.s === 'Course') && cols.some((c) => c.s === 'Faculty')) {
        const xOf = (label: string) => cols.find((c) => c.s.toLowerCase().startsWith(label))?.x;
        const cX = xOf('course');
        const fX = xOf('faculty');
        const sX = xOf('section');
        const dX = xOf('day');
        const stX = xOf('start');
        const eX = xOf('end');
        const rX = xOf('room');
        if (cX && fX && sX && dX && stX && eX && rX) {
          bounds = {
            course: Math.floor(cX - 15),
            faculty: Math.floor(fX - 12),
            section: Math.floor(sX - 12),
            day: Math.floor(dX - 20),
            start: Math.floor(stX - 12),
            end: Math.floor(eX - 15),
            room: Math.floor(Math.min(rX - 80, eX + 45)),
          };
        }
        continue;
      }

      if (!/^\d+$/.test(first)) continue;
      rowsScanned++;

      const courseRaw = cols.find((c) => c.x >= bounds.course && c.x < bounds.faculty)?.s ?? '';
      const facRaw = cols.find((c) => c.x >= bounds.faculty && c.x < bounds.section)?.s ?? '';
      const secRaw = cols.find((c) => c.x >= bounds.section && c.x < bounds.day)?.s ?? '';
      const dayRaw = cols.find((c) => c.x >= bounds.day && c.x < bounds.start)?.s ?? '';
      const startRaw = cols.find((c) => c.x >= bounds.start && c.x < bounds.end)?.s ?? '';
      const endRaw = cols.find((c) => c.x >= bounds.end && c.x < bounds.room)?.s ?? '';
      const roomRaw = cols.filter((c) => c.x >= bounds.room).map((c) => c.s).join(' ');

      if (!facRaw || !courseRaw) continue;
      const day = DAY_MAP[dayRaw.toUpperCase()];
      const startMin = parseClockTime(startRaw);
      const endMin = parseClockTime(endRaw);
      if (!day || startMin === null || endMin === null || endMin <= startMin) continue;

      const initials = splitFacultyInitials(facRaw);
      if (initials.length === 0) continue;
      rowsWithFaculty++;

      const courseCode = courseRaw.trim().toUpperCase().slice(0, 20);
      const section = secRaw.trim().slice(0, 20) || null;
      const room = resolveRoomForDay(roomRaw, day, startMin);
      const type = inferEntryType(courseCode, room, startMin, endMin);
      const prefix = courseCode.match(/^[A-Z]+/)?.[0] ?? null;

      for (const initial of initials) {
        const key = `${initial}|${courseCode}|${section ?? ''}|${day}|${startMin}|${endMin}|${room ?? ''}`;
        if (seen.has(key)) continue;
        seen.add(key);

        entries.push({ initial, courseCode, section, room, type, dayOfWeek: day, startMin, endMin });

        if (prefix) {
          let counts = deptCounts.get(initial);
          if (!counts) {
            counts = new Map();
            deptCounts.set(initial, counts);
          }
          counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
        }
      }
    }
  }

  entries.sort(
    (a, b) =>
      a.initial.localeCompare(b.initial) ||
      DAYS.indexOf(a.dayOfWeek) - DAYS.indexOf(b.dayOfWeek) ||
      a.startMin - b.startMin,
  );

  const initialsSet = new Set(entries.map((e) => e.initial));
  const profiles: ParsedFacultyProfile[] = [...initialsSet].sort().map((initial) => {
    const counts = deptCounts.get(initial);
    let department: string | null = null;
    if (counts) {
      let bestCount = -1;
      for (const [dept, count] of counts) {
        if (count > bestCount) {
          bestCount = count;
          department = dept;
        }
      }
    }
    return { initial, department };
  });

  return {
    entries,
    profiles,
    stats: {
      pages: doc.numPages,
      rowsScanned,
      rowsWithFaculty,
      uniqueEntries: entries.length,
      uniqueFaculty: profiles.length,
    },
  };
}
