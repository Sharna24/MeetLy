import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, TriangleAlert } from 'lucide-react';
import { errorMessage } from '../services/api';
import { getMyAlert, markSafe, sendSosLocation, triggerSos } from '../services/safetyApi';

type Coords = { latitude: number; longitude: number; accuracy?: number };
const toCoords = (p: GeolocationPosition): Coords => ({
  latitude: p.coords.latitude,
  longitude: p.coords.longitude,
  accuracy: p.coords.accuracy,
});

export default function SosButton() {
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [gpsOff, setGpsOff] = useState(false);
  const [responders, setResponders] = useState<string[]>([]);
  const watchId = useRef<number | null>(null);
  const lastSent = useRef(0);

  const stopWatching = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
  }, []);

  const startWatching = useCallback(() => {
    if (watchId.current !== null) return;
    if (!navigator.geolocation) { setGpsOff(true); return; }
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        setGpsOff(false);
        if (Date.now() - lastSent.current < 5000) return; // at most one update every 5 seconds
        lastSent.current = Date.now();
        sendSosLocation(toCoords(p)).catch(() => {});
      },
      () => setGpsOff(true),
      { enableHighAccuracy: true },
    );
  }, []);

  // If an alert is already active (the page was reloaded), carry on sharing.
  useEffect(() => {
    let current = true;
    getMyAlert()
      .then((r) => { if (current && r.alert) { setActive(true); startWatching(); } })
      .catch(() => {});
    return () => { current = false; stopWatching(); };
  }, [startWatching, stopWatching]);

  // While active: refresh who is on the way, and notice if the alert ended elsewhere.
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => {
      getMyAlert()
        .then((r) => {
          if (!r.alert) { setActive(false); stopWatching(); return; }
          setResponders(r.alert.responders.map((x) => x.user.name ?? 'A friend'));
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(t);
  }, [active, stopWatching]);

  // Keep the screen awake during an alert, so location updates keep flowing.
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    navigator.wakeLock.request('screen').then((l) => { lock = l; }).catch(() => {});
    return () => { lock?.release().catch(() => {}); };
  }, [active]);

  async function trigger() {
    setBusy(true);
    setError('');
    try {
      // Do not make someone in danger wait for GPS: accept a recent fix, give up after 3 seconds.
      const coords = await new Promise<Coords | undefined>((resolve) => {
        if (!navigator.geolocation) return resolve(undefined);
        // The browser's own timeout stops while it asks 'Allow location?', so count the seconds here too.
        setTimeout(() => resolve(undefined), 4000);
        navigator.geolocation.getCurrentPosition((p) => resolve(toCoords(p)), () => resolve(undefined), {
          enableHighAccuracy: true, timeout: 3000, maximumAge: 15000,
        });
      });
      await triggerSos(coords ?? {});
      setActive(true);
      startWatching(); // keeps trying, so the location arrives a moment later if the first fix failed
    } catch (e) {
      setError(errorMessage(e, 'Could not send the alert. If you are in danger, call 999.'));
    } finally {
      setBusy(false);
    }
  }

  async function safe() {
    setBusy(true);
    setError('');
    try {
      await markSafe();
      stopWatching();
      setActive(false);
      setResponders([]);
    } catch (e) {
      setError(errorMessage(e, 'Could not update. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  const needsTrusted = /trusted friend/i.test(error);

  if (active) {
    return (
      <div className="panel sos-panel active">
        <h2><TriangleAlert size={20} /> Alert active</h2>
        <p>Your trusted friends can see your location until you mark yourself safe.</p>
        {gpsOff && (
          <p className="warn-list">
            Your location is not being shared (GPS is off or blocked). Your friends did get the alert.
          </p>
        )}
        {responders.length > 0 && <p className="success-note">On their way: {responders.join(', ')}</p>}
        {error && <p className="error">{error}</p>}
        <button type="button" className="secondary sos-btn" onClick={safe} disabled={busy}>
          <ShieldCheck size={20} /> {busy ? 'Updating…' : "I'm safe"}
        </button>
      </div>
    );
  }

  return (
    <div className="panel sos-panel">
      <h2><TriangleAlert size={20} /> Emergency alert</h2>
      <p className="muted">
        One tap sends an alert with your live location to your trusted friends, until you mark yourself safe.
      </p>
      <button type="button" className="danger-solid sos-btn" onClick={trigger} disabled={busy}>
        <TriangleAlert size={22} /> {busy ? 'Sending…' : 'SOS'}
      </button>
      {error && (
        <p className="error">
          {error} {needsTrusted && <Link to="/privacy/safety">Add trusted friends</Link>}
        </p>
      )}
      <p className="muted small">In a real emergency, also call 999.</p>
    </div>
  );
}