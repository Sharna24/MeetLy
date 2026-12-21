import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BellRing, CalendarCheck, HandHeart, History, Hourglass, Plus, UserPlus } from 'lucide-react';
import PokeCard from '../components/PokeCard';
import PokeForm from '../components/PokeForm';
import ReportFlow from '../components/ReportFlow';
import { errorMessage } from '../../controllers/client/services/api';
import { getFriends } from '../../controllers/client/services/friendsApi';
import { getPokes } from '../../controllers/client/services/pokesApi';
import { FriendRow } from '../../models/types/friends';
import { PokesOverview, PokeView } from '../../models/types/pokes';
import { ReportTarget } from '../../models/types/reports';

// A small icon in front of each list's heading.
const SECTION_ICON = {
  needs: <BellRing size={18} />,
  plan: <CalendarCheck size={18} />,
  waiting: <Hourglass size={18} />,
  history: <History size={18} />,
};

export default function Pokes() {
  const [data, setData] = useState<PokesOverview | null>(null);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [error, setError] = useState('');
  const [params, setParams] = useSearchParams();
  const [sending, setSending] = useState(false);
  const [friendId, setFriendId] = useState<string | undefined>();
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const [pokes, f] = await Promise.all([getPokes(), getFriends()]);
      setData(pokes);
      setFriends(f.friends);
      setError('');
    } catch (e) {
      setError(errorMessage(e, 'Could not load your pokes'));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // The Friends page links here with ?friend=ID: open the form with that friend chosen.
  useEffect(() => {
    const wanted = params.get('friend');
    if (wanted) {
      setFriendId(wanted);
      setSending(true);
      setParams({}, { replace: true });
    }
  }, [params, setParams]);

  async function changed() {
    setSending(false);
    setFriendId(undefined);
    await load();
  }

  function openReport(poke: PokeView) {
    setReportTarget({
      itemType: 'poke',
      itemId: poke.id,
      accusedId: poke.other.id,
      accusedName: poke.other.name || poke.other.email,
      preview: poke.motive,
    });
  }

  if (!data) return error ? <p className="error">{error}</p> : <p className="center muted">Loading your pokes…</p>;

  const { today, lastDay } = data;
  const nothing = !data.needsMyAnswer.length && !data.waitingForThem.length && !data.upcoming.length && !data.history.length;

  const section = (title: string, list: PokeView[], kind: 'needs' | 'waiting' | 'plan' | 'history', badge = false) =>
    list.length > 0 && (
      <div className="panel">
        <h2>{SECTION_ICON[kind]} {title} {badge && <span className="badge pink">{list.length}</span>}</h2>
        <div className="pokes">
          {list.map((p) => (
            <PokeCard key={p.id} poke={p} kind={kind} today={today} lastDay={lastDay} onChanged={load} onReport={openReport} />
          ))}
        </div>
      </div>
    );

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Pokes</h1>
          <p className="page-sub">Ask a friend to hang out at a time you are both free.</p>
        </div>
        {!sending && friends.length > 0 && <button onClick={() => setSending(true)}><Plus size={16} /> New poke</button>}
      </div>

      {error && <p className="error">{error}</p>}
      {notice && <p className="success-note" role="status">{notice}</p>}

      {sending && (
        <PokeForm friends={friends} today={today} lastDay={lastDay} friendId={friendId} onSent={changed} onCancel={() => { setSending(false); setFriendId(undefined); }} />
      )}

      {friends.length === 0 && (
        <div className="panel center empty-state">
          <div className="empty-icon pink"><HandHeart /></div>
          <h2>Poke a friend</h2>
          <p className="muted">A poke is a "let's hang out" with a reason and a time you are both free. First, add a friend.</p>
          <Link to="/friends" className="btn"><UserPlus size={16} /> Find friends</Link>
        </div>
      )}

      {friends.length > 0 && nothing && !sending && (
        <div className="panel center empty-state">
          <div className="empty-icon pink"><HandHeart /></div>
          <h2>No pokes yet</h2>
          <p className="muted">Press <strong>New poke</strong>, choose a friend, and Meetly shows the times you are both free.</p>
        </div>
      )}

      {section('Waiting for your answer', data.needsMyAnswer, 'needs', true)}
      {section('Plans', data.upcoming, 'plan')}
      {section('Waiting for their answer', data.waitingForThem, 'waiting')}
      {section('History', data.history, 'history')}

      {/* Report popup + optional "Do you also want to block...?" prompt */}
      <ReportFlow
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onBlocked={() => {
          setNotice('User blocked. Their pokes and activity are now hidden from you.');
          load();
        }}
      />
    </div>
  );
}
