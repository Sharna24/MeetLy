import { useEffect, useRef, useState } from 'react';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? 'Request failed');
  return res.status === 204 ? null : res.json();
}

const toBody = (p: GeolocationPosition) =>
  JSON.stringify({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy });

export default function SosButton() {
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const watchId = useRef<number | null>(null);
  const lastSent = useRef(0);

  const startWatching = () => {
    if (watchId.current !== null || !navigator.geolocation) return;
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        if (Date.now() - lastSent.current < 5000) return; // at most one update every 5 s
        lastSent.current = Date.now();
        api('/sos/alerts/active/location', { method: 'PUT', body: toBody(p) }).catch(() => {});
      },
      () => {},
      { enableHighAccuracy: true },
    );
  };

  const stopWatching = () => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
  };

  // If an alert is already active (page reloaded), carry on sharing.
  useEffect(() => {
    api('/sos/alerts/active')
      .then((r) => { if (r.alert) { setActive(true); startWatching(); } })
      .catch(() => {});
    return stopWatching;
  }, []);

  const trigger = async () => {
    setError('');
    try {
      // Send the alert even if GPS is denied or slow.
      const body = await new Promise<string | undefined>((resolve) =>
        navigator.geolocation
          ? navigator.geolocation.getCurrentPosition((p) => resolve(toBody(p)), () => resolve(undefined), {
              enableHighAccuracy: true,
              timeout: 8000,
            })
          : resolve(undefined),
      );
      await api('/sos/alerts', { method: 'POST', body: body ?? '{}' });
      setActive(true);
      startWatching();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the alert');
    }
  };

  const markSafe = async () => {
    try {
      await api('/sos/alerts/active/safe', { method: 'POST' });
      stopWatching();
      setActive(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update. Try again.');
    }
  };

  return active ? (
    <div>
      <p>Alert active. Your trusted friends can see your location.</p>
      <button onClick={markSafe}>I'm safe</button>
      {error && <p role="alert">{error}</p>}
    </div>
  ) : (
    <div>
      <button onClick={trigger}>SOS</button>
      <p>In a real emergency, also call 999.</p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}