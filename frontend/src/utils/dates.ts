const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toUtc(text: string): Date {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

// "2026-12-14" + 2 -> "2026-12-16"
export function addDays(text: string, days: number): string {
  const date = toUtc(text);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Every date from `from` to `to`, both included.
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

// "2026-12-14" -> "Mon 14 Dec"
export function formatDate(text: string): string {
  const d = toUtc(text);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

// "Today", "Tomorrow", or "Mon 14 Dec"
export function dayLabel(text: string, today: string): string {
  if (text === today) return 'Today';
  if (text === addDays(today, 1)) return 'Tomorrow';
  return formatDate(text);
}
