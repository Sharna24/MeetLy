// Routine sharing (R4): the choices a user has, in one place.

// Who may see my routine: all my friends, only the friends I pick, or nobody.
export const ROUTINE_VISIBILITY = ['friends', 'selected', 'nobody'] as const;
export type RoutineVisibility = (typeof ROUTINE_VISIBILITY)[number];

// How much they see: my classes (course, section, room, faculty) or only when I am busy or free.
export const ROUTINE_DETAIL = ['details', 'busy'] as const;
export type RoutineDetail = (typeof ROUTINE_DETAIL)[number];
