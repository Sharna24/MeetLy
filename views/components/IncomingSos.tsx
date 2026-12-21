import { useEffect, useState } from 'react';
import { ExternalLink, HandHeart, MapPin, Phone, TriangleAlert } from 'lucide-react';
import UserAvatar from './UserAvatars';
import { errorMessage } from '../../controllers/client/services/api';
import { getIncomingAlerts, respondToAlert } from '../../controllers/client/services/safetyApi';
import { IncomingAlert } from '../../models/types/safety';

function ago(iso: string | null): string {
  if (!iso) return '';
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s} seconds ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.round(m / 60)} h ago`;
}

// Alerts from friends who chose me as a trusted friend. Checks for new ones every 5 seconds.
export default function IncomingSos() {
  const [alerts, setAlerts] = useState<IncomingAlert[]>([]);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    const load = () => getIncomingAlerts().then((a) => { if (current) setAlerts(a); }).catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => { current = false; clearInterval(t); };
  }, []);

  async function onMyWay(id: string) {
    setBusyId(id);
    setError('');
    try {
      await respondToAlert(id);
      setAlerts((list) => list.map((a) => (a.id === id ? { ...a, iAmOnMyWay: true } : a)));
    } catch (e) {
      setError(errorMessage(e, 'Could not send your reply'));
    } finally {
      setBusyId('');
    }
  }

  if (alerts.length === 0) return null;

  return (
    <div style={{ marginBottom: 16 }}>
      {error && <p className="error">{error}</p>}
      {alerts.map((a) => {
        const hasLocation = a.latitude !== null && a.longitude !== null;
        const stale = a.locationUpdatedAt !== null && Date.now() - new Date(a.locationUpdatedAt).getTime() > 60_000;
        const name = a.user.name ?? 'A friend';
        return (
          <div key={a.id} className="sos-alert" role="alert">
            <div className="row">
              <UserAvatar user={a.user} />
              <div>
                <strong><TriangleAlert size={16} className="ico-inline" /> {name} needs help</strong>
                <div className="muted small">Alert sent {ago(a.startedAt)}</div>
              </div>
            </div>

            {hasLocation ? (
              <p>
                <MapPin size={16} className="ico-inline" /> Last location {ago(a.locationUpdatedAt)}.{' '}
                <a href={`https://www.google.com/maps?q=${a.latitude},${a.longitude}`} target="_blank" rel="noreferrer">
                  Open in maps <ExternalLink size={13} className="ico-inline" />
                </a>
                {stale && <span className="muted"> They may have lost signal. Try calling.</span>}
              </p>
            ) : (
              <p className="muted">Location is not available yet. Try calling.</p>
            )}

            {a.responders.length > 0 && (
              <p className="small">
                <HandHeart size={15} className="ico-inline" /> On the way: {a.responders.map((r) => r.name ?? 'A friend').join(', ')}
              </p>
            )}

            <div className="form-actions">
              <button type="button" onClick={() => onMyWay(a.id)} disabled={a.iAmOnMyWay || busyId === a.id}>
                <HandHeart size={16} /> {a.iAmOnMyWay ? "You're on the way" : 'On my way'}
              </button>
              {a.user.phone ? (
                <a className="btn secondary" href={`tel:${a.user.phone}`}><Phone size={16} /> Call {name.split(' ')[0]}</a>
              ) : (
                <span className="muted small">No phone number on file</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}