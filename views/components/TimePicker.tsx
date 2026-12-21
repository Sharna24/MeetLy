import { useEffect, useState } from 'react';
import { errorMessage } from '../../controllers/client/services/api';
import { getSharedFree } from '../../controllers/client/services/pokesApi';
import { FreeSpan, PickedTime } from '../../models/types/pokes';
import { dateRange, dayLabel } from '../../controllers/client/utils/dates';
import { durationText, formatMin } from '../../controllers/client/utils/time';

interface Props {
  friendId: string;
  today: string;                              // the first day you can choose
  lastDay: string;                            // the last day you can choose
  initialDate?: string;
  onChange: (time: PickedTime | null) => void; // null = nothing valid chosen yet
}

const DURATIONS = [30, 60, 90, 120, 180, 240];

// Choose a day, then a time inside the free time you and your friend SHARE.
export default function TimePicker({ friendId, today, lastDay, initialDate, onChange }: Props) {
  const [date, setDate] = useState(initialDate ?? '');
  const [slots, setSlots] = useState<FreeSpan[] | null>(null);
  const [start, setStart] = useState<number | ''>('');
  const [length, setLength] = useState(60);
  const [error, setError] = useState('');

  // Whenever the day (or the friend) changes, ask the backend when you are both free.
  useEffect(() => {
    setSlots(null);
    setStart('');
    setError('');
    if (!date) return;
    let current = true; // ignore the answer if the student already picked another day
    getSharedFree(friendId, date)
      .then((r) => current && setSlots(r.slots))
      .catch((e) => current && setError(errorMessage(e, 'Could not load the free times')));
    return () => { current = false; };
  }, [friendId, date]);

  // Start times: every 15 minutes inside a shared free slot, with room for at least 30 minutes.
  const starts: number[] = [];
  for (const s of slots ?? []) {
    for (let t = Math.ceil(s.startMin / 15) * 15; t + 30 <= s.endMin; t += 15) starts.push(t);
  }

  // How long can it last from the chosen start?
  const room = slots?.find((s) => start !== '' && s.startMin <= start && start < s.endMin);
  const lengths = room && start !== '' ? DURATIONS.filter((d) => start + d <= room.endMin) : [];
  const usedLength = lengths.includes(length) ? length : lengths[0];

  // Tell the parent what is chosen (or null).
  useEffect(() => {
    if (date && start !== '' && usedLength) onChange({ date, startMin: start, endMin: start + usedLength });
    else onChange(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, start, usedLength]);

  return (
    <div className="timepicker">
      <label>Which day?</label>
      <div className="days">
        {dateRange(today, lastDay).map((d) => (
          <button type="button" key={d} className={`day-chip ${d === date ? 'on' : ''}`} onClick={() => setDate(d)}>
            {dayLabel(d, today)}
          </button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}

      {date && slots === null && !error && <p className="muted small">Looking at both routines…</p>}

      {slots && slots.length === 0 && (
        <p className="warn-list">You are not both free for 30 minutes on {dayLabel(date, today)}. Try another day.</p>
      )}

      {slots && slots.length > 0 && (
        <>
          <p className="muted small">You are both free:</p>
          <div className="chips">
            {slots.map((s) => (
              <span key={s.startMin} className="chip">
                {formatMin(s.startMin)} - {formatMin(s.endMin)} ({durationText(s.endMin - s.startMin)})
              </span>
            ))}
          </div>
          <div className="form-grid">
            <div>
              <label>Starts at</label>
              <select value={start} onChange={(e) => setStart(e.target.value === '' ? '' : Number(e.target.value))}>
                <option value="">Choose a time</option>
                {starts.map((t) => <option key={t} value={t}>{formatMin(t)}</option>)}
              </select>
            </div>
            <div>
              <label>For how long?</label>
              <select value={usedLength ?? ''} disabled={lengths.length === 0} onChange={(e) => setLength(Number(e.target.value))}>
                {lengths.length === 0 && <option value="">Pick a start time first</option>}
                {lengths.map((d) => <option key={d} value={d}>{durationText(d)}</option>)}
              </select>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
