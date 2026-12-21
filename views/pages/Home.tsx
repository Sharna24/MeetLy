import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarSearch, CalendarX2, Clock3, Ghost, HandHeart, Lock, UserPlus, Users } from 'lucide-react';
import PersonCard from '../components/PersonCard';
import { useAuth } from '../../controllers/client/context/AuthContext';
import { errorMessage } from '../../controllers/client/services/api';
import { getFreeNow } from '../../controllers/client/services/availabilityApi';
import { FreeNow } from '../../models/types/availability';
import { DAYS, durationText, formatMin } from '../../controllers/client/utils/time';
import CheckInCard from '../components/CheckInCard';
import FriendLocations from '../components/FriendLocations';
import IncomingSos from '../components/IncomingSos';

// The first page: which of my friends are free right now?
export default function Home() {
  const { user } = useAuth();
  const [data, setData] = useState<FreeNow | null>(null);
  const [error, setError] = useState('');

  // Load now, and again every minute, because "right now" keeps changing.
  useEffect(() => {
    let current = true;
    const load = () =>
      getFreeNow()
        .then((r) => { if (current) { setData(r); setError(''); } })
        .catch((e) => current && setError(errorMessage(e, 'Could not load your friends\' free time')));
    load();
    const timer = setInterval(load, 60_000);
    return () => { current = false; clearInterval(timer); };
  }, []);

  if (!user) return null;
  const firstName = user.name?.split(' ')[0] ?? 'there';
  const dayName = data ? DAYS.find((d) => d.key === data.day)?.label : '';

  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

  return (
    <div>
      <div className="page-head">
        
        
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span>Hi, {firstName}</span>
            {user.badgeTitle && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: '#fef3c7',
                  color: '#92400e',
                  border: '1px solid #fde68a',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  lineHeight: 1.2,
                }}
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="8" r="6" />
                  <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
                </svg>
                {user.badgeTitle}
              </span>
            )}
          </h1>
          {data && <p className="page-sub">{dayName} · {formatMin(data.nowMin)}</p>}
        </div>
        <Link to="/together" className="btn"><CalendarSearch size={16} /> Find a time together</Link>
        
      </div>
      <IncomingSos />
      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="center muted">Looking at your friends' routines…</p>}

      {data && data.totalFriends === 0 && (
        <div className="panel center empty-state">
          <div className="empty-icon"><Users /></div>
          <h2>See who is free</h2>
          <p className="muted">You have no friends on Meetly yet. Add a classmate, then you will see here who is free.</p>
          <Link to="/friends" className="btn"><UserPlus size={16} /> Find friends</Link>
        </div>
      )}

      {data && data.totalFriends > 0 && (
        <>
          <div className="panel">
            <h2><span className="live-dot" aria-hidden="true" /> Free right now <span className="badge green">{data.free.length}</span></h2>
            {data.free.length === 0 ? (
              <p className="muted">Nobody is free at the moment. Check "Free later today" below, or find a time on another day.</p>
            ) : (
              <div className="people">
                {data.free.map((f) => (
                  <PersonCard
                    key={f.person.id}
                    person={f.person}
                    note={`free until ${formatMin(f.freeUntilMin)} (${durationText(f.minutesLeft)} left)`}
                  >
                    <Link to={`/pokes?friend=${f.person.id}`} className="btn"><HandHeart size={16} /> Poke</Link>
                  </PersonCard>
                ))}
              </div>
            )}
          </div>

          {data.later.length > 0 && (
            <div className="panel">
              <h2><Clock3 size={18} /> Free later today <span className="badge">{data.later.length}</span></h2>
              <div className="people">
                {data.later.map((f) => (
                  <PersonCard key={f.person.id} person={f.person} note={`free from ${formatMin(f.freeFromMin)}`}>
                    <Link to={`/pokes?friend=${f.person.id}`} className="btn secondary"><HandHeart size={16} /> Poke</Link>
                  </PersonCard>
                ))}
              </div>
            </div>
          )}

          <ul className="home-notes">
            {data.busyCount > 0 && (
              <li><BookOpen size={16} /> {data.busyCount} {plural(data.busyCount, 'friend is', 'friends are')} busy for the rest of today.</li>
            )}
            {data.hiddenCount > 0 && (
              <li><Ghost size={16} /> {data.hiddenCount} {plural(data.hiddenCount, 'friend is', 'friends are')} in Ghost Mode.</li>
            )}
            {data.notSharedCount > 0 && (
              <li><Lock size={16} /> {data.notSharedCount} {plural(data.notSharedCount, 'friend keeps their', 'friends keep their')} routine private.</li>
            )}
            {data.noRoutineCount > 0 && (
              <li><CalendarX2 size={16} /> {data.noRoutineCount} {plural(data.noRoutineCount, 'friend has', 'friends have')} not added a routine yet.</li>
            )}
          </ul>
        </>
        
      )}
      <CheckInCard />
      <FriendLocations />
    </div>
  );
}
