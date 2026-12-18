// Chat rules in one place, so they are easy to change.
export const MAX_MESSAGE_LENGTH = 1000;  // characters in one message
export const PAGE_SIZE = 50;             // messages loaded at a time
export const RATE_LIMIT_COUNT = 10;      // at most this many messages ...
export const RATE_LIMIT_SECONDS = 10;    // ... in this many seconds (stops spam)
