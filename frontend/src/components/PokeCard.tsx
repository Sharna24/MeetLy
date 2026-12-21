import { useState } from 'react';
import { errorMessage } from '../services/api';
import { acceptPoke, cancelPoke, counterPoke, rejectPoke } from '../services/pokesApi';
import { PickedTime, PokeView } from '../types/pokes';
import { dayLabel } from '../utils/dates';
import { formatMin } from '../utils/time';
import TimePicker from './TimePicker';
import Icon from './Icon';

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
          <Icon name="calendar" size={13} /> {dayLabel(poke.date, today)} · <Icon name="clock" size={13} /> {formatMin(poke.startMin)} - {formatMin(poke.endMin)}
        </div>
        {kind === 'history' && <div className="muted small">{endText(poke)}</div>}
        {kind === 'waiting' && <div className="muted small">Waiting for {name} to answer…</div>}

        {kind === 'needs' && !suggesting && (
          <div className="form-actions">
            <button disabled={busy} onClick={() => run(() => acceptPoke(poke.id))}>Accept</button>
            <button className="secondary" disabled={busy} onClick={() => setSuggesting(true)}>Another time</button>
            <button className="secondary" disabled={busy} onClick={() => run(() => rejectPoke(poke.id))}>Not now</button>
          </div>
        )}

        {kind === 'needs' && suggesting && (
          <div className="suggest">
            <TimePicker friendId={poke.other.id} today={today} lastDay={lastDay} initialDate={poke.date} onChange={setTime} />
            <div className="form-actions">
              <button disabled={busy || !time} onClick={() => time && run(() => counterPoke(poke.id, time))}>Send this time</button>
              <button className="secondary" disabled={busy} onClick={() => setSuggesting(false)}>Back</button>
            </div>
          </div>
        )}

        {kind === 'waiting' && poke.iAmSender && (
          <div className="form-actions">
            <button className="secondary" disabled={busy} onClick={() => run(() => cancelPoke(poke.id))}>Take it back</button>
          </div>
        )}

        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}
