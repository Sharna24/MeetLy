import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, X } from 'lucide-react';
import { errorMessage } from '../../controllers/client/services/api';
import { getBuildings, getMyLocation, saveCheckIn, stopSharing } from '../../controllers/client/services/safetyApi';
import { Building, MyLocation } from '../../models/types/safety';

const DURATIONS = [
  { minutes: 30, label: '30 minutes' },
  { minutes: 60, label: '1 hour' },
  { minutes: 120, label: '2 hours' },
  { minutes: 240, label: '4 hours' },
];
const untilText = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// Home: tell friends where you are. Nothing is shared until you press the button, and it expires by itself.
export default function CheckInCard() {
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [mine, setMine] = useState<MyLocation | null>(null);
  const [building, setBuilding] = useState('');
  const [room, setRoom] = useState('');
  const [minutes, setMinutes] = useState(60);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(() => getMyLocation().then(setMine).catch(() => {}), []);

  useEffect(() => {
    getBuildings()
      .then((b) => { setBuildings(b); setBuilding((cur) => cur || b[0]?.id || ''); })
      .catch((e) => setError(errorMessage(e, 'Could not load the campus buildings')));
    refresh();
    const t = setInterval(refresh, 60_000); // an expired check-in disappears by itself
    return () => clearInterval(t);
  }, [refresh]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!building) return;
    setBusy(true);
    setError('');
    try {
      setMine(await saveCheckIn({ building, room: room.trim() || undefined, durationMinutes: minutes }));
      setRoom('');
    } catch (err) {
      setError(errorMessage(err, 'Could not share your location'));
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    setBusy(true);
    setError('');
    try {
      await stopSharing();
      await refresh();
    } catch (err) {
      setError(errorMessage(err, 'Could not stop sharing'));
    } finally {
      setBusy(false);
    }
  }

  const current = mine?.checkIn;

  return (
    <div className="panel">
      <h2><MapPin size={18} /> Where are you?</h2>

      {current && (
        <>
          <p className="summary-line">
            <MapPin size={18} />
            <span>
              Sharing: {current.buildingName}{current.room ? ` · ${current.room}` : ''} until {untilText(current.expiresAt)}
            </span>
          </p>
          {mine?.hiddenByGhostMode && (
            <p className="warn-list">
              Ghost Mode is on, so friends cannot see this check-in. <Link to="/privacy/ghost-mode">Manage Ghost Mode</Link>
            </p>
          )}
          <div className="form-actions" style={{ marginBottom: 12 }}>
            <button type="button" className="secondary sm" onClick={stop} disabled={busy}><X size={15} /> Stop sharing</button>
          </div>
        </>
      )}

      <form onSubmit={submit}>
        <div className="form-grid">
          <label>Building
            <select value={building} onChange={(e) => setBuilding(e.target.value)} required>
              {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label>Room (optional)
            <input value={room} onChange={(e) => setRoom(e.target.value)} maxLength={20} placeholder="e.g. 4F-12" />
          </label>
          <label>Share for
            <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {DURATIONS.map((d) => <option key={d.minutes} value={d.minutes}>{d.label}</option>)}
            </select>
          </label>
        </div>
        {error && (
          <p className="error">
            {error} {/ghost/i.test(error) && <Link to="/privacy/ghost-mode">Manage Ghost Mode</Link>}
          </p>
        )}
        <div className="form-actions">
          <button type="submit" disabled={busy || !building}>
            <MapPin size={16} /> {busy ? 'Saving…' : current ? 'Update my location' : 'Share my location'}
          </button>
        </div>
      </form>
      <p className="muted small">Only your friends see this. It ends by itself, and your phone is never tracked.</p>
    </div>
  );
}