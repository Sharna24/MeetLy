import { addDays, dayOfDate, isRealDate, nowInZone, clock } from '../src/common/dates';
import { covers, intersect, subtract } from '../src/common/slots';

describe('time slots: intersect, subtract, covers', () => {
  it('intersect keeps only the time both people are free', () => {
    expect(intersect([{ startMin: 480, endMin: 600 }], [{ startMin: 540, endMin: 720 }])).toEqual([{ startMin: 540, endMin: 600 }]);
  });

  it('intersect works with several slots and sorts the result', () => {
    const mine = [{ startMin: 480, endMin: 570 }, { startMin: 650, endMin: 1110 }];
    const theirs = [{ startMin: 480, endMin: 660 }, { startMin: 740, endMin: 1110 }];
    expect(intersect(mine, theirs)).toEqual([
      { startMin: 480, endMin: 570 },
      { startMin: 650, endMin: 660 },
      { startMin: 740, endMin: 1110 },
    ]);
  });

  it('intersect is empty when slots only touch or do not meet', () => {
    expect(intersect([{ startMin: 480, endMin: 540 }], [{ startMin: 540, endMin: 600 }])).toEqual([]);
    expect(intersect([], [{ startMin: 1, endMin: 2 }])).toEqual([]);
  });

  it('subtract cuts a busy time out of the middle, the start, the end, or all of a slot', () => {
    const free = [{ startMin: 480, endMin: 720 }];
    expect(subtract(free, [{ startMin: 540, endMin: 600 }])).toEqual([{ startMin: 480, endMin: 540 }, { startMin: 600, endMin: 720 }]);
    expect(subtract(free, [{ startMin: 400, endMin: 500 }])).toEqual([{ startMin: 500, endMin: 720 }]);
    expect(subtract(free, [{ startMin: 700, endMin: 800 }])).toEqual([{ startMin: 480, endMin: 700 }]);
    expect(subtract(free, [{ startMin: 400, endMin: 800 }])).toEqual([]);
  });

  it('subtract ignores busy times that do not touch, and handles several at once', () => {
    const free = [{ startMin: 480, endMin: 720 }];
    expect(subtract(free, [{ startMin: 720, endMin: 800 }])).toEqual(free);
    expect(subtract(free, [{ startMin: 500, endMin: 520 }, { startMin: 600, endMin: 620 }])).toEqual([
      { startMin: 480, endMin: 500 }, { startMin: 520, endMin: 600 }, { startMin: 620, endMin: 720 },
    ]);
  });

  it('covers is true only when ONE slot holds the whole time', () => {
    const slots = [{ startMin: 480, endMin: 570 }, { startMin: 600, endMin: 700 }];
    expect(covers(slots, 480, 570)).toBe(true);
    expect(covers(slots, 500, 560)).toBe(true);
    expect(covers(slots, 560, 610)).toBe(false); // spans the gap between two slots
    expect(covers(slots, 690, 710)).toBe(false); // sticks out at the end
    expect(covers([], 480, 500)).toBe(false);
  });
});

describe('dates', () => {
  it('knows real dates from fake ones', () => {
    expect(isRealDate('2026-12-14')).toBe(true);
    expect(isRealDate('2028-02-29')).toBe(true); // leap year
    expect(isRealDate('2026-02-29')).toBe(false);
    expect(isRealDate('2026-02-31')).toBe(false);
    expect(isRealDate('2026-13-01')).toBe(false);
    expect(isRealDate('14/12/2026')).toBe(false);
    expect(isRealDate('')).toBe(false);
  });

  it('finds the day of the week', () => {
    expect(dayOfDate('2026-12-12')).toBe('SAT');
    expect(dayOfDate('2026-12-13')).toBe('SUN');
    expect(dayOfDate('2026-12-14')).toBe('MON');
    expect(dayOfDate('2026-12-18')).toBe('FRI');
  });

  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-13', 14)).toBe('2026-12-27');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('works out "now" in Dhaka, even when the server clock is in UTC', () => {
    const real = clock.now;
    clock.now = () => new Date('2026-12-13T04:00:00Z'); // 10:00 in Dhaka
    expect(nowInZone('Asia/Dhaka')).toEqual({ date: '2026-12-13', minutes: 600 });
    clock.now = () => new Date('2026-12-13T20:30:00Z'); // already the next day in Dhaka: 02:30
    expect(nowInZone('Asia/Dhaka')).toEqual({ date: '2026-12-14', minutes: 150 });
    clock.now = real;
  });
});
