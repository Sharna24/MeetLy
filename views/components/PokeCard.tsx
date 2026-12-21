import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { ArrowLeft, CalendarClock, CalendarDays, Check, CircleCheck, CircleSlash, Clock3, Hourglass, Send, Undo2, X } from 'lucide-react';
import { errorMessage } from '../../controllers/client/services/api';
import { acceptPoke, cancelPoke, counterPoke, rejectPoke } from '../../controllers/client/services/pokesApi';
import { PickedTime, PokeView } from '../../models/types/pokes';
import { dayLabel } from '../../controllers/client/utils/dates';
import { formatMin } from '../../controllers/client/utils/time';
import TimePicker from './TimePicker';

interface Props {
  poke: PokeView;
  kind: 'needs' | 'waiting' | 'plan' | 'history';
  today: string;
  lastDay: string;
  onChanged: () => void; // called after any action, so the page reloads
  // Called when the user double-clicks a poke someone else sent them (to open the Report popup).
  onReport?: (poke: PokeView) => void;
}

// Clicks on buttons inside a reportable poke should not open the Report popup.
function isInteractive(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest('button, a, input, select, textarea, label'));
}

// What happened to a poke that is over, in words.
function endText(p: PokeView): string {
  if (p.status === 'rejected') return p.iAmSender ? 'They said no' : 'You said no';
  if (p.status === 'cancelled') return p.iAmSender ? 'You took it back' : 'They took it back';
  if (p.status === 'accepted') return 'It happened';
  return 'Nobody answered in time';
}

export default function PokeCard({ poke, kind, today, lastDay, onChanged, onReport }: Props) {
  const name = poke.other.name || poke.other.email;
  // Only a poke the other person sent to me can be reported (I cannot report my own poke).
  const reportable = !poke.iAmSender && Boolean(onReport);
  const [suggesting, setSuggesting] = useState(false);
  const [time, setTime] = useState<PickedTime | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
      onChanged();
    } catch (e) {
      setError(errorMessage(e, 'That did not work'));
      setBusy(false);
    }
  }

  const headline =
    kind === 'needs'
      ? poke.round === 0 ? `${name} poked you` : `${name} suggested another time`
      : kind === 'waiting'
        ? poke.round === 0 ? `You poked ${name}` : `You suggested another time to ${name}`
        : kind === 'plan' ? `Plan with ${name}` : `${name}`;

  return (
    <div
      className={`poke ${kind} ${reportable ? 'reportable' : ''}`}
      title={reportable ? 'Double-click to report' : undefined}
      onDoubleClick={
        reportable
          ? (e) => {
              if (!isInteractive(e.target)) onReport?.(poke);
            }
          : undefined
      }
    >
      {reportable && <span className="report-hint">Double-click to report</span>}
      {poke.other.avatarUrl ? (
        <img className="avatar" src={poke.other.avatarUrl} alt="" referrerPolicy="no-referrer" />
      ) : (
        <div className="avatar initial">{name.charAt(0).toUpperCase()}</div>
      )}

      <div className="poke-body">
        <div className="muted small">{headline}</div>
        <div className="poke-motive">{poke.motive}</div>
        <div className="poke-when">
          <span><CalendarDays size={15} /> {dayLabel(poke.date, today)}</span>
          <span><Clock3 size={15} /> {formatMin(poke.startMin)} - {formatMin(poke.endMin)}</span>
        </div>
        {kind === 'history' && (
          <div className="muted small poke-end">
            {poke.status === 'accepted' ? <CircleCheck size={14} color="var(--green-600)" /> : <CircleSlash size={14} />} {endText(poke)}
          </div>
        )}
        {kind === 'waiting' && <div className="muted small poke-end"><Hourglass size={14} /> Waiting for {name} to answer…</div>}

        {kind === 'needs' && !suggesting && (
          <div className="form-actions">
            <button disabled={busy} onClick={() => run(() => acceptPoke(poke.id))}><Check size={16} /> Accept</button>
            <button className="secondary" disabled={busy} onClick={() => setSuggesting(true)}><CalendarClock size={16} /> Another time</button>
            <button className="secondary" disabled={busy} onClick={() => run(() => rejectPoke(poke.id))}><X size={16} /> Not now</button>
          </div>
        )}

        {kind === 'needs' && suggesting && (
          <div className="suggest">
            <TimePicker friendId={poke.other.id} today={today} lastDay={lastDay} initialDate={poke.date} onChange={setTime} />
            <div className="form-actions">
              <button disabled={busy || !time} onClick={() => time && run(() => counterPoke(poke.id, time))}><Send size={16} /> Send this time</button>
              <button className="secondary" disabled={busy} onClick={() => setSuggesting(false)}><ArrowLeft size={16} /> Back</button>
            </div>
          </div>
        )}

        {kind === 'waiting' && poke.iAmSender && (
          <div className="form-actions">
            <button className="secondary" disabled={busy} onClick={() => run(() => cancelPoke(poke.id))}><Undo2 size={16} /> Take it back</button>
          </div>
        )}

        {kind === 'plan' && (
          <div className="form-actions">
            <Link className="btn secondary" to={`/chat?friend=${poke.other.id}`}><MessageCircle size={16} /> Message {name}</Link>
          </div>
        )}

        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}
