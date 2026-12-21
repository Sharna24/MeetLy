import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon';
import PersonCard from '../components/PersonCard';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../services/api';
import { getFreeNow } from '../services/availabilityApi';
import { FreeNow } from '../types/availability';
import { DAYS, durationText, formatMin } from '../utils/time';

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

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Hi, {firstName} <Icon name="flower" size={24} style={{ color: '#db2777' }} /></h1>
          {data && <div className="muted">{dayName} · {formatMin(data.nowMin)}</div>}
        </div>
        <Link to="/together"><button><Icon name="search" size={16} /> Find a time together</button></Link>
      </div>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="center muted">Looking at your friends' routines…</p>}

      {data && data.totalFriends === 0 && (
        <div className="panel center">
          <div className="big-emoji"><Icon name="users" size={44} /></div>
          <p className="muted">You have no friends on Meetly yet. Add a classmate, then you will see here who is free.</p>
          <Link to="/friends"><button>Find friends</button></Link>
        </div>
      )}

      {data && data.totalFriends > 0 && (
        <>
          <div className="panel">
            <h2><Icon name="dot" size={16} style={{ color: '#22c55e' }} /> Free right now <span className="badge">{data.free.length}</span></h2>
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
                    <Link to={`/pokes?friend=${f.person.id}`}><button><Icon name="mail" size={15} /> Poke</button></Link>
                  </PersonCard>
                ))}
              </div>
            )}
          </div>

          {data.later.length > 0 && (
            <div className="panel">
              <h2><Icon name="clock" size={17} /> Free later today <span className="badge">{data.later.length}</span></h2>
              <div className="people">
                {data.later.map((f) => (
                  <PersonCard key={f.person.id} person={f.person} note={`free from ${formatMin(f.freeFromMin)}`}>
                    <Link to={`/pokes?friend=${f.person.id}`}><button className="secondary"><Icon name="mail" size={15} /> Poke</button></Link>
                  </PersonCard>
                ))}
              </div>
            </div>
          )}

          <p className="muted small home-notes">
            {data.busyCount > 0 && <><Icon name="book" size={14} /> {data.busyCount} {data.busyCount === 1 ? 'friend is' : 'friends are'} busy for the rest of today. </>}
            {data.hiddenCount > 0 && <><Icon name="ghost" size={14} /> {data.hiddenCount} {data.hiddenCount === 1 ? 'friend is' : 'friends are'} in Ghost Mode. </>}
            {data.notSharedCount > 0 && <><Icon name="lock" size={14} /> {data.notSharedCount} {data.notSharedCount === 1 ? 'friend keeps their' : 'friends keep their'} routine private. </>}
            {data.noRoutineCount > 0 && <><Icon name="calendar" size={14} /> {data.noRoutineCount} {data.noRoutineCount === 1 ? 'friend has' : 'friends have'} not added a routine yet.</>}
          </p>
        </>
      )}
    </div>
  );
}
