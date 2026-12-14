// A stretch of time on one day, in minutes after midnight.
export interface Span {
  startMin: number;
  endMin: number;
}

// The times that are inside BOTH lists. Free [8:00-10:00] and [9:00-12:00] share [9:00-10:00].
export function intersect(a: Span[], b: Span[]): Span[] {
  const out: Span[] = [];
  for (const x of a) {
    for (const y of b) {
      const startMin = Math.max(x.startMin, y.startMin);
      const endMin = Math.min(x.endMin, y.endMin);
      if (startMin < endMin) out.push({ startMin, endMin });
    }
  }
  return out.sort((p, q) => p.startMin - q.startMin);
}

// Cut the busy times out of the free times.
export function subtract(slots: Span[], busy: Span[]): Span[] {
  let pieces = [...slots];
  for (const b of busy) {
    const next: Span[] = [];
    for (const s of pieces) {
      if (b.endMin <= s.startMin || b.startMin >= s.endMin) {
        next.push(s); // this busy time does not touch this piece
        continue;
      }
      if (s.startMin < b.startMin) next.push({ startMin: s.startMin, endMin: b.startMin });
      if (b.endMin < s.endMin) next.push({ startMin: b.endMin, endMin: s.endMin });
    }
    pieces = next;
  }
  return pieces.sort((p, q) => p.startMin - q.startMin);
}

// Does one of the slots completely contain start..end?
export function covers(slots: Span[], startMin: number, endMin: number): boolean {
  return slots.some((s) => s.startMin <= startMin && endMin <= s.endMin);
}
