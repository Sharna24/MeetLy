import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, ChevronRight, HandHeart, Lock, SquareDashed } from 'lucide-react';
import RoutineGrid from '../components/RoutineGrid';
import { errorMessage } from '../../controllers/client/services/api';
import { getFriendRoutine } from '../../controllers/client/services/sharingApi';
import { RoutineEntry } from '../../models/types/routine';
import { FriendRoutine as Data } from '../../models/types/sharing';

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
      <div className="panel center empty-state">
        <div className="empty-icon"><Lock /></div>
        <p>{error}</p>
        <Link to="/friends" className="btn secondary"><ArrowLeft size={16} /> Back to friends</Link>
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
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link to="/friends">Friends</Link>
            <ChevronRight size={14} />
            <span aria-current="page">{name}</span>
          </nav>
          <h1>{name}'s routine</h1>
        </div>
        <span className="chip neutral">
          {data.access === 'details' ? <><BookOpen size={14} /> Class details shared</> : <><SquareDashed size={14} /> Busy / free only</>}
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

      <div className="link-row">
        <Link to={`/pokes?friend=${data.person.id}`} className="btn"><HandHeart size={16} /> Poke {name}</Link>
        <Link to="/friends" className="btn secondary"><ArrowLeft size={16} /> Back to friends</Link>
      </div>
    </div>
  );
}
