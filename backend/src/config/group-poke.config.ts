// Group pokes (F18): the rules in one place, so they are easy to change.
// The day limits, the shortest/longest hangout and the length of the reason are the same as for a
// normal poke (poke.config.ts).
export const MIN_INVITEES = 2;          // "several friends": at least 2 (one friend is a normal poke)
export const MAX_INVITEES = 10;         // at most 10 friends in one group poke
export const MAX_OPEN_GROUP_POKES = 5;  // at most 5 group pokes waiting at the same time (stops spam)
export const REPLY_NOTE_MAX = 200;      // length of the note that comes with an answer

export const GROUP_POKE_STATUSES = ['open', 'confirmed', 'cancelled'] as const;
export type GroupPokeStatus = (typeof GROUP_POKE_STATUSES)[number];

export const GROUP_POKE_ANSWERS = ['pending', 'yes', 'no', 'suggest'] as const;
export type GroupPokeAnswer = (typeof GROUP_POKE_ANSWERS)[number];
