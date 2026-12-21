import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, CircleHelp, Clock, PartyPopper, Plus, Send, UserPlus, X } from 'lucide-react';
import { errorMessage } from '../../controllers/client/services/api';
import { getFriends } from '../../controllers/client/services/friendsApi';
import { cancelGroupPoke, confirmGroupPoke, createGroupPoke, getGroupPokes, replyGroupPoke } from '../../controllers/client/services/groupPokesApi';
import { getGroup } from '../../controllers/client/services/groupsApi';
import { FriendRow, Person } from '../../models/types/friends';
import { GroupPokeAnswer, GroupPokeView } from '../../models/types/groupPokes';
import { addDays, dayLabel } from '../../controllers/client/utils/dates';
import { durationText, formatMin, fromInput, toInput } from '../../controllers/client/utils/time';

const IDEAS = ['Lunch at the canteen?', 'Study group?', 'Coffee break?', 'Movie night?', 'Football match?', 'Project meeting?'];
const MIN_INVITEES = 2; // the same limits as the backend
const MAX_INVITEES = 10;

const nameOf = (p: Person) => p.name || p.email;

const ANSWER_TEXT: Record<GroupPokeAnswer, string> = { pending: 'No answer yet', yes: 'Can come', no: "Can't come", suggest: 'Suggested another time' };

function AnswerIcon({ answer }: { answer: GroupPokeAnswer }) {
  if (answer === 'yes') return <Check size={14} aria-hidden="true" />;
  if (answer === 'no') return <X size={14} aria-hidden="true" />;
  if (answer === 'suggest') return <Clock size={14} aria-hidden="true" />;
  return <CircleHelp size={14} aria-hidden="true" />;
}

// ---------- the form to make a group poke ----------

function GroupPokeForm({ friends, today, lastDay, preset, onDone, onCancel }: {
  friends: FriendRow[]; today: string; lastDay: string; preset: string[]; onDone: () => void; onCancel: () => void;
}) {
  const [picked, setPicked] = useState<string[]>(preset);
  const [motive, setMotive] = useState('');
  const [date, setDate] = useState(today);
  const [start, setStart] = useState('13:00');
  const [end, setEnd] = useState('14:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const ready = picked.length >= MIN_INVITEES && picked.length <= MAX_INVITEES && motive.trim() && start && end;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    const startMin = fromInput(start);
    const endMin = fromInput(end);
    if (endMin <= startMin) return setError('The end time must be after the start time');
    setBusy(true);
    setError('');
    try {
      await createGroupPoke({ friendIds: picked, motive: motive.trim(), date, startMin, endMin });
      onDone();
    } catch (err) {
      setError(errorMessage(err, 'Could not send the group poke'));
      setBusy(false);
    }
  }

  return (
    <form className="panel" onSubmit={submit}>
      <h2><PartyPopper size={18} /> New group poke</h2>

      <label>Who? <span className="muted small">(choose {MIN_INVITEES} to {MAX_INVITEES} friends)</span></label>
      <div className="pick-list">
        {friends.map((f) => (
          <label key={f.user.id} className="pick-row">
            <input type="checkbox" checked={picked.includes(f.user.id)} disabled={f.user.ghostMode} onChange={() => toggle(f.user.id)} />
            <span>{nameOf(f.user)}{f.user.ghostMode ? ' (Ghost Mode)' : ''}</span>
          </label>
        ))}
      </div>

      <div className="gp-times">
        <label htmlFor="gp-date">Day
          <input id="gp-date" type="date" value={date} min={today} max={lastDay} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label htmlFor="gp-start">From
          <input id="gp-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
        </label>
        <label htmlFor="gp-end">To
          <input id="gp-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />
        </label>
      </div>

      <label htmlFor="gp-motive">What for?</label>
      <div className="chips ideas">
        {IDEAS.map((t) => (
          <button type="button" key={t} className="secondary" onClick={() => setMotive(t)}>{t}</button>
        ))}
      </div>
      <input id="gp-motive" value={motive} onChange={(e) => setMotive(e.target.value)} maxLength={140} placeholder="Or write your own" />

      {error && <p className="error">{error}</p>}
      <div className="form-actions">
        <button disabled={busy || !ready}><Send size={16} /> {busy ? 'Sending…' : `Poke ${picked.length || ''} friends`}</button>
        <button type="button" className="secondary" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}

// ---------- one group poke ----------

function GroupPokeCard({ poke, today, onChanged }: { poke: GroupPokeView; today: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [suggesting, setSuggesting] = useState(false);
  const [note, setNote] = useState('');
  const [sDate, setSDate] = useState(poke.date);
  const [sStart, setSStart] = useState(toInput(poke.startMin));
  const [sEnd, setSEnd] = useState(toInput(poke.endMin));

  async function run(job: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await job();
      setSuggesting(false);
      onChanged();
    } catch (e) {
      setError(errorMessage(e, 'That did not work'));
    }
    setBusy(false);
  }

  const answer = (a: 'yes' | 'no') => run(() => replyGroupPoke(poke.id, { answer: a, note: note.trim() || undefined }));
  const suggest = () => {
    const startMin = fromInput(sStart);
    const endMin = fromInput(sEnd);
    if (endMin <= startMin) return setError('The end time must be after the start time');
    return run(() => replyGroupPoke(poke.id, { answer: 'suggest', note: note.trim() || undefined, date: sDate, startMin, endMin }));
  };

  const live = poke.status === 'open' && !poke.expired;
  const statusText = poke.status === 'cancelled' ? 'Cancelled' : poke.status === 'confirmed' ? (poke.finished ? 'Done' : 'Confirmed') : poke.expired ? 'Expired' : 'Waiting for answers';

  return (
    <div className="poke group-poke">
      <div className="poke-body">
        <div className="poke-title">
          <strong>{poke.iAmOrganizer ? 'You poked your friends' : `${nameOf(poke.organizer)} poked you and others`}</strong>
          <span className={`chip gp-status ${poke.status}`}>{statusText}</span>
        </div>
        <div className="poke-motive">“{poke.motive}”</div>
        <div className="muted small">
          {dayLabel(poke.date, today)} ({poke.day}) · {formatMin(poke.startMin)}–{formatMin(poke.endMin)} · {durationText(poke.endMin - poke.startMin)}
        </div>

        <div className="gp-counts small">
          <span>{poke.counts.yes} yes</span> · <span>{poke.counts.no} no</span> · <span>{poke.counts.suggest} other time</span> · <span>{poke.counts.pending} waiting</span>
        </div>

        <ul className="gp-invitees">
          {poke.invitees.map((i) => (
            <li key={i.person.id} className={`gp-answer ${i.answer}`}>
              <AnswerIcon answer={i.answer} />
              <span><strong>{nameOf(i.person)}</strong>: {ANSWER_TEXT[i.answer]}
                {i.answer === 'suggest' && i.suggestDate && i.suggestStartMin !== null && i.suggestEndMin !== null &&
                  ` (${dayLabel(i.suggestDate, today)} ${formatMin(i.suggestStartMin)}–${formatMin(i.suggestEndMin)})`}
                {i.note && <em className="muted"> — “{i.note}”</em>}
              </span>
            </li>
          ))}
        </ul>

        {live && !poke.iAmOrganizer && !suggesting && (
          <>
            <input aria-label="A note (optional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Add a short note (optional)" />
            <div className="form-actions">
              <button disabled={busy} onClick={() => answer('yes')}><Check size={16} /> {poke.myAnswer === 'yes' ? 'Yes (chosen)' : 'I can come'}</button>
              <button className="secondary" disabled={busy} onClick={() => answer('no')}><X size={16} /> {poke.myAnswer === 'no' ? "No (chosen)" : "I can't"}</button>
              <button className="secondary" disabled={busy} onClick={() => setSuggesting(true)}><Clock size={16} /> Another time</button>
            </div>
          </>
        )}

        {live && !poke.iAmOrganizer && suggesting && (
          <div>
            <div className="gp-times">
              <label>Day<input type="date" value={sDate} min={today} onChange={(e) => setSDate(e.target.value)} /></label>
              <label>From<input type="time" value={sStart} onChange={(e) => setSStart(e.target.value)} /></label>
              <label>To<input type="time" value={sEnd} onChange={(e) => setSEnd(e.target.value)} /></label>
            </div>
            <div className="form-actions">
              <button disabled={busy} onClick={suggest}>Send my suggestion</button>
              <button className="secondary" disabled={busy} onClick={() => setSuggesting(false)}>Back</button>
            </div>
          </div>
        )}

        {live && poke.iAmOrganizer && (
          <div className="form-actions">
            <button disabled={busy || poke.counts.yes === 0} title={poke.counts.yes === 0 ? 'Wait for at least one yes' : ''} onClick={() => run(() => confirmGroupPoke(poke.id))}>
              <Check size={16} /> Confirm the plan
            </button>
            <button className="secondary" disabled={busy} onClick={() => run(() => cancelGroupPoke(poke.id))}><X size={16} /> Cancel</button>
          </div>
        )}

        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

// ---------- the page ----------

export default function GroupPokes() {
  const [data, setData] = useState<{ today: string; lastDay: string; pokes: GroupPokeView[] } | null>(null);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [error, setError] = useState('');
  const [making, setMaking] = useState(false);
  const [preset, setPreset] = useState<string[]>([]);
  const [params, setParams] = useSearchParams();

  const load = useCallback(async () => {
    try {
      const [g, f] = await Promise.all([getGroupPokes(), getFriends()]);
      setData(g);
      setFriends(f.friends);
      setError('');
    } catch (e) {
      setError(errorMessage(e, 'Could not load your group pokes'));
    }
  }, []);

  useEffect(() => { load(); const t = setInterval(load, 20_000); return () => clearInterval(t); }, [load]);

  // The group chat links here with ?group=ID: start the form with that group's friends chosen.
  useEffect(() => {
    const groupId = params.get('group');
    if (!groupId) return;
    setParams({}, { replace: true });
    getGroup(groupId)
      .then((g) => getFriends().then((f) => {
        const mine = new Set(f.friends.map((x) => x.user.id));
        setPreset(g.members.filter((m) => mine.has(m.id)).map((m) => m.id));
        setMaking(true);
      }))
      .catch(() => setMaking(true));
  }, [params, setParams]);

  if (!data) return error ? <p className="error">{error}</p> : <p className="center muted">Loading your group pokes…</p>;

  const { today } = data;
  const lastDay = data.lastDay || addDays(today, 14);
  const open = data.pokes.filter((p) => p.status === 'open' && !p.expired);
  const rest = data.pokes.filter((p) => !(p.status === 'open' && !p.expired));
  const enough = friends.length >= MIN_INVITEES;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Group pokes</h1>
          <p className="page-sub">Ask {MIN_INVITEES} or more friends to the same plan. Each one says yes, no, or suggests another time.</p>
        </div>
        {!making && enough && <button onClick={() => { setPreset([]); setMaking(true); }}><Plus size={16} /> New group poke</button>}
      </div>

      {error && <p className="error">{error}</p>}

      {making && (
        <GroupPokeForm key={preset.join(',')} friends={friends} today={today} lastDay={lastDay} preset={preset}
          onDone={() => { setMaking(false); load(); }} onCancel={() => setMaking(false)} />
      )}

      {!enough && (
        <div className="panel center empty-state">
          <div className="empty-icon pink"><PartyPopper /></div>
          <h2>Poke a few friends at once</h2>
          <p className="muted">You need at least {MIN_INVITEES} friends first.</p>
          <Link to="/friends" className="btn"><UserPlus size={16} /> Find friends</Link>
        </div>
      )}

      {enough && data.pokes.length === 0 && !making && (
        <div className="panel center empty-state">
          <div className="empty-icon pink"><PartyPopper /></div>
          <h2>No group pokes yet</h2>
          <p className="muted">Plan a lunch, a study session or a match with a few friends.</p>
        </div>
      )}

      {open.length > 0 && (
        <div className="panel">
          <h2>Open</h2>
          <div className="pokes">{open.map((p) => <GroupPokeCard key={p.id} poke={p} today={today} onChanged={load} />)}</div>
        </div>
      )}
      {rest.length > 0 && (
        <div className="panel">
          <h2>Earlier</h2>
          <div className="pokes">{rest.map((p) => <GroupPokeCard key={p.id} poke={p} today={today} onChanged={load} />)}</div>
        </div>
      )}
    </div>
  );
}
