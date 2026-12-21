// Group chat (F18): the rules in one place, so they are easy to change.
// The message length and the "10 messages in 10 seconds" limit are the same as in one-to-one chat (chat.config.ts).
export const MAX_GROUP_NAME = 40;   // characters in a group name
export const MAX_GROUP_MEMBERS = 30; // people in one group, including the owner
export const GROUP_PAGE_SIZE = 50;  // messages loaded at a time
