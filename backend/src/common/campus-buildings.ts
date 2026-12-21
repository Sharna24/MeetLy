export const CAMPUS_BUILDINGS = [
  { id: 'library', name: 'Library' },
  { id: 'cafeteria', name: 'Cafeteria' },
  { id: 'main-building', name: 'Main Building' },
] as const;

export const BUILDING_IDS: string[] = CAMPUS_BUILDINGS.map((b) => b.id);