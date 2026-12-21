import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PokeCard from '../components/PokeCard';
import PokeForm from '../components/PokeForm';
import ReportFlow from '../components/ReportFlow';
import Icon from '../components/Icon';
import { errorMessage } from '../services/api';
import { getFriends } from '../services/friendsApi';
import { getPokes } from '../services/pokesApi';
import { FriendRow } from '../types/friends';
import { PokesOverview, PokeView } from '../types/pokes';
import { ReportTarget } from '../types/reports';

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
        <h2>{title} {badge && <span className="badge">{list.length}</span>}</h2>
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
        <h1>Pokes</h1>
        {!sending && friends.length > 0 && <button onClick={() => setSending(true)}><Icon name="mail" size={16} /> New poke</button>}
      </div>

      {error && <p className="error">{error}</p>}
      {notice && <p className="success-note" role="status">{notice}</p>}

      {sending && (
        <PokeForm friends={friends} today={today} lastDay={lastDay} friendId={friendId} onSent={changed} onCancel={() => { setSending(false); setFriendId(undefined); }} />
      )}

      {friends.length === 0 && (
        <div className="panel center">
          <div className="big-emoji"><Icon name="mail" size={44} /></div>
          <h2>Poke a friend</h2>
          <p>A poke is a "let's hang out" with a reason and a time you are both free. First, add a friend.</p>
          <Link to="/friends"><button>Find friends</button></Link>
        </div>
      )}

      {friends.length > 0 && nothing && !sending && (
        <div className="panel center">
          <div className="big-emoji"><Icon name="mail" size={44} /></div>
          <h2>No pokes yet</h2>
          <p>Press <strong>New poke</strong>, choose a friend, and Meetly shows the times you are both free.</p>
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
