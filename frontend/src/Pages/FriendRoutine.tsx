import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Icon from '../components/Icon';
import RoutineGrid from '../components/RoutineGrid';
import { errorMessage } from '../services/api';
import { getFriendRoutine } from '../services/sharingApi';
import { RoutineEntry } from '../types/routine';
import { FriendRoutine as Data } from '../types/sharing';

// R4: a friend's week, showing only what they chose to share with me.
export default function FriendRoutine() {
  const { id = '' } = useParams();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    setError('');
    getFriendRoutine(id).then(setData).catch((e) => setError(errorMessage(e, 'Could not load this routine')));
  }, [id]);

  if (error) {
    return (
      <div className="panel center">
        <div className="big-emoji"><Icon name="lock" size={44} /></div>
        <p>{error}</p>
        <Link to="/friends">← Back to friends</Link>
      </div>
    );
  }
  if (!data) return <p className="center muted">Loading…</p>;

  const name = data.person.name || data.person.email;
  // "Only busy / free": draw each busy time as a plain grey "Busy" block, with no class details.
  const blocks: RoutineEntry[] = data.access === 'details'
    ? data.entries.map((e) => ({ ...e, semester: data.semester }))
    : data.busy.map((b, i) => ({
        id: `busy-${i}`, semester: data.semester, courseCode: 'Busy', section: null, faculty: null, room: null, type: 'other', ...b,
      }));

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="muted small"><Link to="/friends"><Icon name="users" size={14} /> Friends</Link> › {name}</div>
          <h1>{name}'s routine</h1>
        </div>
        <span className="chip">
          {data.access === 'details'
            ? <><Icon name="book" size={14} /> Class details shared</>
            : <><Icon name="square" size={13} /> Busy / free only</>}
        </span>
      </div>

      <div className="panel">
        {data.busy.length === 0 ? (
          <p className="muted">{name} has not added any classes for {data.semester} yet.</p>
        ) : (
          <>
            <p className="muted small">{data.semester} · the green blocks are free time</p>
            <RoutineGrid entries={blocks} freeSlots={data.slots} dayStartMin={data.dayStartMin} dayEndMin={data.dayEndMin} />
          </>
        )}
      </div>

      <div className="ghost-links">
        <Link to={`/pokes?friend=${data.person.id}`}><Icon name="mail" size={15} /> Poke {name}</Link>
        <Link to="/friends">← Back to friends</Link>
      </div>
    </div>
  );
}
