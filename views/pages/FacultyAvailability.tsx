import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../controllers/client/context/AuthContext';
import { errorMessage } from '../../controllers/client/services/api';
import { getFacultyAvailability } from '../../controllers/client/services/routineApi';
import {
  Day,
  FacultyAvailabilityItem,
  FacultyAvailabilityResponse,
  FacultyAvailableSlot,
  RoomSource,
} from '../../models/types/routine';
import { DAYS, durationText, formatMin } from '../../controllers/client/utils/time';

function roomText(room: string | null, source: RoomSource): string {
  if (!room) return 'Room not listed';
  switch (source) {
    case 'office_hours':
      return `Room ${room}`;
    case 'office':
      return `Office: ${room}`;
    case 'prev_class':
      return `Last room: ${room}`;
    case 'next_class':
      return `Next room: ${room}`;
    default:
      return `Room ${room}`;
  }
}

function dayShort(day: Day): string {
  return DAYS.find((d) => d.key === day)?.short ?? day;
}

function dayLabel(day: Day): string {
  return DAYS.find((d) => d.key === day)?.label ?? day;
}

function SlotRow({ slot }: { slot: FacultyAvailableSlot }) {
  const shortened = slot.startMin !== slot.facultyStartMin || slot.endMin !== slot.facultyEndMin;
  return (
    <div className={`fac-slot ${slot.kind}`}>
      <div className="fac-slot-main">
        <span className="fac-day">{dayShort(slot.day)}</span>
        <span className="fac-time">
          {formatMin(slot.startMin)} - {formatMin(slot.endMin)}
          <span className="muted small"> ({durationText(slot.endMin - slot.startMin)})</span>
        </span>
        <span className={`tag ${slot.kind === 'office_hours' ? 'office-hours' : 'gap'}`}>
          {slot.kind === 'office_hours' ? 'Office hours' : 'Free gap'}
        </span>
        <span className={`fac-room ${slot.room ? '' : 'empty'}`}>
          📍 {roomText(slot.room, slot.roomSource)}
        </span>
      </div>

      {(shortened || slot.prevClass || slot.nextClass) && (
        <div className="fac-slot-notes muted small">
          {shortened && (
            <span>
              Faculty free {formatMin(slot.facultyStartMin)} - {formatMin(slot.facultyEndMin)}
            </span>
          )}
          {slot.prevClass && (
            <span>
              After {slot.prevClass.courseCode}
              {slot.prevClass.room ? ` (${slot.prevClass.room})` : ''}
              {slot.prevClass.endMin !== undefined ? ` at ${formatMin(slot.prevClass.endMin)}` : ''}
            </span>
          )}
          {slot.nextClass && (
            <span>
              Before {slot.nextClass.courseCode}
              {slot.nextClass.room ? ` (${slot.nextClass.room})` : ''}
              {slot.nextClass.startMin !== undefined ? ` at ${formatMin(slot.nextClass.startMin)}` : ''}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function FacultyCard({ fac }: { fac: FacultyAvailabilityItem }) {
  const label = fac.name || fac.initial || fac.email || 'Faculty';
  const shown = fac.slots.slice(0, 6);
  const [expanded, setExpanded] = useState(false);
  const visibleSlots = expanded ? fac.slots : shown;

  return (
    <div className={`fac-card ${fac.freeNow ? 'now' : ''}`}>
      <div className="fac-head">
        {fac.avatarUrl ? (
          <img className="avatar" src={fac.avatarUrl} alt="" referrerPolicy="no-referrer" />
        ) : (
          <div className="avatar initial">{label.charAt(0).toUpperCase()}</div>
        )}
        <div className="person-text">
          <div className="fac-name-row">
            <strong>{label}</strong>
            {fac.initial && fac.initial !== label && <span className="tag faculty">{fac.initial}</span>}
            {fac.source === 'verified' ? (
              <span className="tag verified">Verified</span>
            ) : (
              <span className="tag schedule">Schedule</span>
            )}
            {fac.freeNow && (
              <span className="tag free-now">
                Free now · {durationText(fac.freeNow.minutesLeft)} left
              </span>
            )}
          </div>
          <div className="muted small">
            {[
              fac.designation,
              fac.department,
              fac.officeRoom ? `Office: ${fac.officeRoom}` : null,
              fac.email,
            ].filter(Boolean).join(' · ')}
          </div>
          {fac.notes && <div className="muted small">Note: {fac.notes}</div>}
        </div>
      </div>

      <div className="fac-slots">
        {visibleSlots.map((slot, idx) => (
          <SlotRow key={`${slot.day}-${slot.startMin}-${slot.kind}-${idx}`} slot={slot} />
        ))}
      </div>

      {fac.slots.length > shown.length && (
        <button
          type="button"
          className="link-btn small fac-toggle"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? 'Show fewer slots' : `Show all ${fac.slots.length} slots`}
        </button>
      )}
    </div>
  );
}

// VIEW: F6 – Faculty availability with room number.
export default function FacultyAvailability() {
  const { user } = useAuth();
  const [data, setData] = useState<FacultyAvailabilityResponse | null>(null);
  const [day, setDay] = useState<Day | ''>('');
  const [department, setDepartment] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [onlyOfficeHours, setOnlyOfficeHours] = useState(false);
  const [matchMine, setMatchMine] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const PAGE_SIZE = 60;

  // Short debounce so typing doesn't spam the API.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    getFacultyAvailability({
      day: day || undefined,
      department: department || undefined,
      q: debouncedQ || undefined,
      onlyOfficeHours,
      matchMine,
      limit: PAGE_SIZE,
      offset: 0,
    })
      .then((res) => {
        if (!current) return;
        setData(res);
        setError('');
      })
      .catch((e) => {
        if (!current) return;
        setError(errorMessage(e, 'Could not load faculty availability'));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => { current = false; };
  }, [day, department, debouncedQ, onlyOfficeHours, matchMine]);

  async function loadMore() {
    if (!data || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await getFacultyAvailability({
        day: day || undefined,
        department: department || undefined,
        q: debouncedQ || undefined,
        onlyOfficeHours,
        matchMine,
        limit: PAGE_SIZE,
        offset: data.faculty.length,
      });
      setData((prev) =>
        prev
          ? {
              ...next,
              faculty: [...prev.faculty, ...next.faculty],
            }
          : next,
      );
      setError('');
    } catch (e) {
      setError(errorMessage(e, 'Could not load more faculty'));
    } finally {
      setLoadingMore(false);
    }
  }

  const freeNowList = data ? data.freeNowFaculty : [];

  return (
    <div className="wide">
      <div className="page-head">
        <div>
          <h1>
            Faculty availability 🧑‍🏫{' '}
            {data && <span className="badge">{data.semester}</span>}
          </h1>
          {data && (
            <div className="muted small">
              {dayLabel(data.day)} · {formatMin(data.nowMin)}
            </div>
          )}
        </div>
        <Link to="/routine">
          <button className="secondary">
            {user?.role === 'faculty' ? '📅 Edit my routine / office hours' : '📅 My routine'}
          </button>
        </Link>
      </div>

      {user?.role === 'faculty' && (
        <div className="ghost-note small">
          <strong>Sharing your availability:</strong> add your classes and <em>Office hours</em> entries on{' '}
          <Link to="/routine">Routine</Link>, and set your office/desk room on{' '}
          <Link to="/profile">Profile</Link>. Only verified faculty without Ghost Mode appear here.
        </div>
      )}

      {data && !data.studentHasRoutine && user?.role !== 'faculty' && (
        <div className="warn-list">
          Add your own routine to filter faculty availability down to your free slots.{' '}
          <Link to="/routine">Go to Routine</Link>
        </div>
      )}

      <div className="panel">
        <div className="fac-filters">
          <label className="fac-search">
            Search faculty, initial, course, or room
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="e.g. MMM, Rahman, CSE425, 04F-12A"
            />
          </label>
          <label className="fac-dept">
            Department
            <select value={department} onChange={(e) => setDepartment(e.target.value)}>
              <option value="">All departments</option>
              {(data?.departments ?? []).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="days">
          <button
            type="button"
            className={`day-chip ${day === '' ? 'on' : ''}`}
            onClick={() => setDay('')}
          >
            All days
          </button>
          {DAYS.map((d) => (
            <button
              type="button"
              key={d.key}
              className={`day-chip ${day === d.key ? 'on' : ''}`}
              onClick={() => setDay(d.key)}
            >
              {data?.day === d.key ? `${d.short} (today)` : d.short}
            </button>
          ))}
        </div>

        <div className="fac-checks">
          <label className="fac-check">
            <input
              type="checkbox"
              checked={matchMine}
              onChange={(e) => setMatchMine(e.target.checked)}
            />
            <span>Match my free slots</span>
          </label>
          <label className="fac-check">
            <input
              type="checkbox"
              checked={onlyOfficeHours}
              onChange={(e) => setOnlyOfficeHours(e.target.checked)}
            />
            <span>Office hours only</span>
          </label>
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      {!loading && freeNowList.length > 0 && (
        <div className="panel">
          <h2>
            🟢 Free right now <span className="badge">{data?.freeNowCount ?? freeNowList.length}</span>
          </h2>
          <div className="fac-now-grid">
            {freeNowList.map((f) => {
              const fn = f.freeNow!;
              const label = f.name || f.initial || f.email || 'Faculty';
              return (
                <div key={f.id} className="fac-now-card">
                  <div className="fac-name-row">
                    <strong>{label}</strong>
                    {f.initial && f.initial !== label && <span className="tag faculty">{f.initial}</span>}
                  </div>
                  <div className="small muted">
                    {fn.kind === 'office_hours' ? 'Office hours' : 'Free gap'} · until{' '}
                    {formatMin(fn.untilMin)} ({durationText(fn.minutesLeft)} left)
                  </div>
                  <div className="fac-room-line small">
                    📍 {roomText(fn.room, fn.roomSource)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="panel">
        <h2>
          {day ? `Available on ${dayLabel(day)}` : 'Available faculty'}{' '}
          {data && <span className="badge">{data.totalMatched}</span>}
        </h2>

        {loading && <p className="muted">Looking up faculty routines…</p>}

        {!loading && data && data.faculty.length === 0 && (
          <div className="center fac-empty">
            <div className="big-emoji">🧑‍🏫</div>
            <p className="muted">
              No matching faculty are free for at least {data.minFreeMinutes} minutes with these filters.
            </p>
            <div className="form-actions" style={{ justifyContent: 'center' }}>
              {matchMine && data.studentHasRoutine && (
                <button type="button" className="secondary" onClick={() => setMatchMine(false)}>
                  Show all faculty times
                </button>
              )}
              {onlyOfficeHours && (
                <button type="button" className="secondary" onClick={() => setOnlyOfficeHours(false)}>
                  Include free gaps
                </button>
              )}
              {day && (
                <button type="button" className="secondary" onClick={() => setDay('')}>
                  Show all days
                </button>
              )}
            </div>
          </div>
        )}

        {!loading && data && data.faculty.length > 0 && (
          <>
            <div className="fac-list">
              {data.faculty.map((fac) => (
                <FacultyCard key={fac.id} fac={fac} />
              ))}
            </div>
            {data.faculty.length < data.totalMatched && (
              <div className="center fac-more">
                <p className="muted small">
                  Showing {data.faculty.length} of {data.totalMatched} faculty
                </p>
                <button type="button" className="secondary" onClick={loadMore} disabled={loadingMore}>
                  {loadingMore ? 'Loading…' : `Show more (${data.totalMatched - data.faculty.length} remaining)`}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {data && (data.hiddenCount > 0 || data.noRoutineCount > 0) && (
        <p className="muted small home-notes">
          {data.hiddenCount > 0 && (
            <>👻 {data.hiddenCount} verified faculty {data.hiddenCount === 1 ? 'member is' : 'members are'} in Ghost Mode. </>
          )}
          {data.noRoutineCount > 0 && (
            <>📅 {data.noRoutineCount} verified faculty {data.noRoutineCount === 1 ? 'member has' : 'members have'} not shared a routine yet.</>
          )}
        </p>
      )}
    </div>
  );
}
