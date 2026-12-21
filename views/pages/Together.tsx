import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarX2, Clock3, Ghost, HandHeart, Lock, UserPlus, Users } from 'lucide-react';
import { errorMessage } from '../../controllers/client/services/api';
import { getFreeNow, getTogether } from '../../controllers/client/services/availabilityApi';
import { getFriends } from '../../controllers/client/services/friendsApi';
import { Together as TogetherResult } from '../../models/types/availability';
import { FriendRow } from '../../models/types/friends';
import { addDays, dateRange, dayLabel } from '../../controllers/client/utils/dates';
import { durationText, formatMin } from '../../controllers/client/utils/time';

const MAX_FRIENDS = 5;
const DAYS_AHEAD = 14;

// Pick some friends and a day, and see when ALL of you are free.
export default function Together() {
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [today, setToday] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [date, setDate] = useState('');
  const [result, setResult] = useState<TogetherResult | null>(null);
  const [error, setError] = useState('');

  // The friend list, and what "today" is (the server knows the Dhaka date).
  useEffect(() => {
    Promise.all([getFriends(), getFreeNow()])
      .then(([f, now]) => { setFriends(f.friends); setToday(now.today); setDate(now.today); })
      .catch((e) => setError(errorMessage(e, 'Could not load your friends')));
  }, []);

  // Search again whenever the chosen friends or the day change.
  useEffect(() => {
    setResult(null);
    if (chosen.length === 0 || !date) return;
    let current = true; // ignore an old answer if the choice already changed
    setError('');
    getTogether(chosen, date)
      .then((r) => current && setResult(r))
      .catch((e) => current && setError(errorMessage(e, 'Could not look up the free times')));
    return () => { current = false; };
  }, [chosen, date]);

  function toggle(id: string) {
    setChosen((now) => (now.includes(id) ? now.filter((x) => x !== id) : now.length < MAX_FRIENDS ? [...now, id] : now));
  }

  if (!friends) return error ? <p className="error">{error}</p> : <p className="center muted">Loading your friends…</p>;

  const name = (p: { name: string | null; email: string }) => p.name || p.email;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Find a time together</h1>
          <p className="page-sub">Pick friends and a day. Meetly finds the times you are all free.</p>
        </div>
      </div>

      {friends.length === 0 ? (
        <div className="panel center empty-state">
          <div className="empty-icon"><Users /></div>
          <p className="muted">You need friends first. Add a classmate, then come back.</p>
          <Link to="/friends" className="btn"><UserPlus size={16} /> Find friends</Link>
        </div>
      ) : (
        <>
          <div className="panel">
            <h2>1. Who is coming? <span className="muted small">(up to {MAX_FRIENDS})</span></h2>
            <div className="pick-list">
              {friends.map((f) => {
                const on = chosen.includes(f.user.id);
                const full = !on && chosen.length >= MAX_FRIENDS;
                return (
                  <label key={f.user.id} className={`pick ${on ? 'on' : ''} ${f.user.ghostMode ? 'off' : ''}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={full || f.user.ghostMode}
                      onChange={() => toggle(f.user.id)}
                    />
                    <span>{name(f.user)}</span>
                    {f.user.ghostMode && <span className="tag ghost"><Ghost /> Ghost Mode</span>}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="panel">
            <h2>2. Which day?</h2>
            <div className="days">
              {dateRange(today, addDays(today, DAYS_AHEAD)).map((d) => (
                <button type="button" key={d} className={`day-chip ${d === date ? 'on' : ''}`} onClick={() => setDate(d)}>
                  {dayLabel(d, today)}
                </button>
              ))}
            </div>
          </div>

          <div className="panel">
            <h2>3. You are all free</h2>
            {error && <p className="error">{error}</p>}
            {chosen.length === 0 && <p className="muted">Choose at least one friend above.</p>}
            {chosen.length > 0 && !result && !error && <p className="muted small">Comparing routines…</p>}

            {result && (
              <>
                {result.needsMyRoutine && (
                  <p className="warn-list">Add your own routine first, so we know when you are free. <Link to="/routine">Go to Routine</Link></p>
                )}
                {(result.hidden.length > 0 || result.notShared.length > 0 || result.noRoutine.length > 0) && (
                  <ul className="home-notes">
                    {result.hidden.length > 0 && (
                      <li><Ghost size={16} /> Left out (Ghost Mode): {result.hidden.map(name).join(', ')}</li>
                    )}
                    {result.notShared.length > 0 && (
                      <li><Lock size={16} /> Left out (routine is private): {result.notShared.map(name).join(', ')}</li>
                    )}
                    {result.noRoutine.length > 0 && (
                      <li><CalendarX2 size={16} /> Left out (no routine yet): {result.noRoutine.map(name).join(', ')}</li>
                    )}
                  </ul>
                )}

                {!result.needsMyRoutine && result.people.length > 0 && result.slots.length === 0 && (
                  <p className="warn-list">You are not all free for 30 minutes on {dayLabel(result.date, today)}. Try another day or fewer friends.</p>
                )}

                {result.slots.length > 0 && (
                  <>
                    <p className="muted small">With {result.people.map(name).join(', ')}:</p>
                    <div className="chips">
                      {result.slots.map((s) => (
                        <span key={s.startMin} className="chip">
                          <Clock3 size={14} /> {formatMin(s.startMin)} - {formatMin(s.endMin)} ({durationText(s.endMin - s.startMin)})
                        </span>
                      ))}
                    </div>
                    {result.people.length === 1 ? (
                      <div className="form-actions">
                        <Link to={`/pokes?friend=${result.people[0].id}`} className="btn"><HandHeart size={16} /> Poke {name(result.people[0])}</Link>
                      </div>
                    ) : (
                      <p className="muted small">Group pokes are coming later. For now, poke one friend at a time and pick one of these times.</p>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
