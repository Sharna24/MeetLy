import { Day } from '../config/routine.config';

// All "what time is it now?" questions go through here, so tests can set the time:
//   clock.now = () => new Date('2026-12-13T04:00:00Z');
export const clock = { now: (): Date => new Date() };

// Today's date ("2026-12-13") and the minutes since midnight, in a given time zone.
export function nowInZone(timeZone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(clock.now());
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

// Is this text a real calendar date like "2026-12-13"? ("2026-02-31" is not.)
export function isRealDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = text.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// "2026-12-13" -> "SUN"
const BY_JS_DAY: Day[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export function dayOfDate(text: string): Day {
  const [y, m, d] = text.split('-').map(Number);
  return BY_JS_DAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

// "2026-12-13" + 2 -> "2026-12-15"
export function addDays(text: string, days: number): string {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
