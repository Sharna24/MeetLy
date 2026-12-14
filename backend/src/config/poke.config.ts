// Settings for the poke feature. Change them here if your needs change.

// "Today" and "now" are worked out in this time zone, whatever time zone the server runs in.
export const POKE_TIMEZONE = 'Asia/Dhaka';

export const MAX_DAYS_AHEAD = 14;       // you can poke for today and up to 14 days from now
export const MIN_POKE_MIN = 30;         // a hangout lasts at least 30 minutes...
export const MAX_POKE_MIN = 240;        // ...and at most 4 hours
export const MOTIVE_MAX = 140;          // length of "Lunch?", "Study together?"...
export const MAX_PENDING_PER_FRIEND = 3; // at most 3 unanswered pokes to the same friend
export const MAX_COUNTERS = 5;          // how many times a time may be changed back and forth

export const POKE_STATUSES = ['pending', 'accepted', 'rejected', 'cancelled'] as const;
export type PokeStatus = (typeof POKE_STATUSES)[number];
