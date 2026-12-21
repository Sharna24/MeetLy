import {
  computeFacultyAvailabilitySlots,
  computeFacultyWindows,
  FacultyEntryInput,
} from '../../controllers/services/free-time.service';

const makeEntry = (
  dayOfWeek: FacultyEntryInput['dayOfWeek'],
  startMin: number,
  endMin: number,
  type: FacultyEntryInput['type'] = 'class',
  room: string | null = null,
  courseCode = 'CSE101',
): FacultyEntryInput => ({ dayOfWeek, startMin, endMin, type, room, courseCode });

describe('computeFacultyWindows & computeFacultyAvailabilitySlots', () => {
  it('treats office_hours as available and subtracts them from surrounding gaps', () => {
    const entries = [
      makeEntry('SUN', 480, 560, 'class', '09G-31T', 'CSE425'),       // 8:00 - 9:20
      makeEntry('SUN', 600, 660, 'office_hours', '04F-12A', 'OH'),   // 10:00 - 11:00
      makeEntry('SUN', 750, 830, 'class', '09G-32T', 'CSE421'),      // 12:30 - 1:50
    ];

    const windows = computeFacultyWindows(entries, '04F-99B', { day: 'SUN' });
    expect(windows).toEqual([
      {
        day: 'SUN',
        startMin: 560,
        endMin: 600,
        kind: 'gap',
        room: '04F-99B',
        roomSource: 'office',
        courseCode: null,
        prevClass: { courseCode: 'CSE425', room: '09G-31T', endMin: 560 },
        nextClass: { courseCode: 'CSE421', room: '09G-32T', startMin: 750 },
      },
      {
        day: 'SUN',
        startMin: 600,
        endMin: 660,
        kind: 'office_hours',
        room: '04F-12A',
        roomSource: 'office_hours',
        courseCode: 'OH',
        prevClass: null,
        nextClass: null,
      },
      {
        day: 'SUN',
        startMin: 660,
        endMin: 750,
        kind: 'gap',
        room: '04F-99B',
        roomSource: 'office',
        courseCode: null,
        prevClass: { courseCode: 'CSE425', room: '09G-31T', endMin: 560 },
        nextClass: { courseCode: 'CSE421', room: '09G-32T', startMin: 750 },
      },
      {
        day: 'SUN',
        startMin: 830,
        endMin: 1110,
        kind: 'gap',
        room: '04F-99B',
        roomSource: 'office',
        courseCode: null,
        prevClass: { courseCode: 'CSE421', room: '09G-32T', endMin: 830 },
        nextClass: null,
      },
    ]);
  });

  it('resolves room fallback: office_hours room -> officeRoom -> prev_class -> next_class -> null', () => {
    // Office hours with no room uses officeRoom
    const ohFallback = computeFacultyWindows(
      [makeEntry('MON', 600, 660, 'office_hours', null, 'OH')],
      '04F-10A',
      { day: 'MON', onlyOfficeHours: true },
    );
    expect(ohFallback[0].room).toBe('04F-10A');
    expect(ohFallback[0].roomSource).toBe('office');

    // Gap with no officeRoom falls back to prevClass room, then nextClass room
    const classFallback = computeFacultyWindows(
      [
        makeEntry('TUE', 570, 650, 'class', '09G-11A', 'CSE220'), // 9:30 - 10:50
      ],
      null,
      { day: 'TUE' },
    );
    expect(classFallback).toEqual([
      expect.objectContaining({
        startMin: 480,
        endMin: 570,
        room: '09G-11A',
        roomSource: 'next_class',
      }),
      expect.objectContaining({
        startMin: 650,
        endMin: 1110,
        room: '09G-11A',
        roomSource: 'prev_class',
      }),
    ]);

    // No officeRoom and no classes with room -> null
    const noRoom = computeFacultyWindows(
      [makeEntry('WED', 570, 650, 'class', null, 'CSE220')],
      null,
      { day: 'WED' },
    );
    expect(noRoom[0].room).toBeNull();
    expect(noRoom[0].roomSource).toBeNull();
  });

  it('intersects faculty windows with student free slots and keeps overlaps >= 30 min', () => {
    const entries = [
      makeEntry('SUN', 480, 560, 'class', '09G-31T', 'CSE425'),
      makeEntry('SUN', 600, 720, 'office_hours', '04F-12A', 'OH'), // 10:00 - 12:00
    ];
    const studentFree = [
      { day: 'SUN' as const, startMin: 630, endMin: 700 }, // 10:30 - 11:40 (70m overlap with OH)
      { day: 'SUN' as const, startMin: 580, endMin: 599 }, // 19m overlap with gap -> dropped
    ];

    const slots = computeFacultyAvailabilitySlots(entries, null, studentFree, { day: 'SUN' });
    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({
      day: 'SUN',
      kind: 'office_hours',
      startMin: 630,
      endMin: 700,
      facultyStartMin: 600,
      facultyEndMin: 720,
      room: '04F-12A',
      roomSource: 'office_hours',
    });
  });

  it('filters to office hours only when requested', () => {
    const entries = [
      makeEntry('THU', 480, 560, 'class', '09G-31T', 'CSE425'),
      makeEntry('THU', 600, 660, 'office_hours', '04F-12A', 'OH'),
    ];
    const slots = computeFacultyAvailabilitySlots(
      entries,
      '04F-12A',
      [{ day: 'THU', startMin: 480, endMin: 1110 }],
      { day: 'THU', onlyOfficeHours: true },
    );
    expect(slots).toHaveLength(1);
    expect(slots[0].kind).toBe('office_hours');
  });
});
