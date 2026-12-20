// Trust & safety rules in one place.

// How many reports one person may submit inside the rolling window.
export const REPORT_RATE_LIMIT_COUNT = 5;
export const REPORT_RATE_LIMIT_WINDOW_MINUTES = 10;

// Reason text limit (the UI enforces 500 too).
export const REPORT_REASON_MAX = 500;

// Chat evidence keeps this many messages before and after the reported message.
export const EVIDENCE_CONTEXT_MESSAGES = 5;

// Evidence is deleted this many days after the report is resolved/dismissed.
export const EVIDENCE_RETENTION_DAYS = 90;

// Longest suspension an admin can apply from a report.
export const SUSPENSION_MAX_DAYS = 365;

// Categories counted as more serious by severity scoring and task priority.
export const SERIOUS_REPORT_CATEGORIES = [
  'Harassment',
  'Sexual offence',
  'Violence or threats',
  'Hate speech',
];

export function isSeriousCategory(category: string): boolean {
  const text = category.toLowerCase();
  return (
    SERIOUS_REPORT_CATEGORIES.some((c) => c.toLowerCase() === text) ||
    ['harass', 'abuse', 'bully', 'threat', 'violen', 'hate', 'sexual', 'stalk', 'assault', 'fake account', 'fake profile', 'impersonat'].some(
      (word) => text.includes(word),
    )
  );
}
