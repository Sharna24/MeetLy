import {
  inferEntryType,
  parseClockTime,
  resolveRoomForDay,
  splitFacultyInitials,
} from '../../controllers/services/bracu-schedule-pdf';

describe('bracu-schedule-pdf helpers', () => {
  it('parses 12-hour clock times accurately', () => {
    expect(parseClockTime('08:00 AM')).toBe(480);
    expect(parseClockTime('12:00 PM')).toBe(720);
    expect(parseClockTime('12:30 PM')).toBe(750);
    expect(parseClockTime('02:00 PM')).toBe(840);
    expect(parseClockTime('12:15 AM')).toBe(15);
    expect(parseClockTime('bad')).toBeNull();
  });

  it('resolves simple and per-day room strings', () => {
    expect(resolveRoomForDay('12B-23C', 'SUN')).toBe('12B-23C');
    const multi = 'SUN 2:00PM: 07A-08C; TUE 2:00PM: 09G-31T';
    expect(resolveRoomForDay(multi, 'SUN', 840)).toBe('07A-08C');
    expect(resolveRoomForDay(multi, 'TUE', 840)).toBe('09G-31T');

    const sameDayMulti = 'SUN 9:30AM: 09G-01C; SUN 2:00PM: 09G-02C';
    expect(resolveRoomForDay(sameDayMulti, 'SUN', 840)).toBe('09G-02C');
    expect(resolveRoomForDay('', 'MON')).toBeNull();
  });

  it('splits multi-faculty initials cleanly', () => {
    expect(splitFacultyInitials('ASMM,EAK')).toEqual(['ASMM', 'EAK']);
    expect(splitFacultyInitials('CMR, DFD')).toEqual(['CMR', 'DFD']);
    expect(splitFacultyInitials('SHO')).toEqual(['SHO']);
  });

  it('infers labs from duration or lab room/course suffix', () => {
    expect(inferEntryType('CSE110', '09G-01L', 480, 650)).toBe('lab'); // 170 min
    expect(inferEntryType('CSE425', '09G-31T', 480, 560)).toBe('class'); // 80 min
  });
});
