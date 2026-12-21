import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, MapPin, Phone, Plus, Save, Trash2, Users, X } from 'lucide-react';
import UserAvatar from '../components/UserAvatars';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../services/api';
import { addTrusted, getMyLocation, listFriends, listTrusted, removeTrusted, savePhone, stopSharing } from '../services/safetyApi';
import { FriendRow, MyLocation, PublicUser } from '../types/safety';

const MAX_TRUSTED = 5;
const untilText = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export default function SafetySettings() {
  const { user, setUser } = useAuth();
  const [trusted, setTrusted] = useState<PublicUser[]>([]);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [loc, setLoc] = useState<MyLocation | null>(null);
  const [pick, setPick] = useState('');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [t, f, l] = await Promise.all([listTrusted(), listFriends(), getMyLocation()]);
      setTrusted(t);
      setFriends(f);
      setLoc(l);
      setLoaded(true);
    } catch (e) {
      setError(errorMessage(e, 'Could not load your safety settings'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadSettings(); }, [loadSettings]);

  if (!user) return null;

  const candidates = friends.filter((f) => !trusted.some((t) => t.id === f.user.id));
  const full = trusted.length >= MAX_TRUSTED;

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try { await action(); } catch (e) { setError(errorMessage(e, fallback)); } finally { setBusy(false); }
  }

  const add = () => pick && run(async () => { setTrusted(await addTrusted(pick)); setPick(''); }, 'Could not add this friend');
  const remove = (id: string) => run(async () => { await removeTrusted(id); setTrusted((t) => t.filter((x) => x.id !== id)); }, 'Could not remove this friend');
  const stop = () => run(async () => { await stopSharing(); setLoc(await getMyLocation()); }, 'Could not stop sharing');

  function submitPhone(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      const res = await savePhone(phone.trim());
      setUser({ ...user!, phone: res.phone });
      setMessage('Phone number saved.');
    }, 'Could not save your phone number');
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link to="/privacy">User Privacy</Link>
            <ChevronRight size={14} />
            <span aria-current="page">Safety &amp; location</span>
          </nav>
          <h1>Safety &amp; location</h1>
          <p className="page-sub">Choose who gets your SOS alerts and control what you share.</p>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {message && <p className="success-note">{message}</p>}

      <section className="panel">
        <h2>Trusted friends <span className="badge">{trusted.length}/{MAX_TRUSTED}</span></h2>
        <p className="muted small">They get your SOS alert with your live location. They must be your friends, and an unfriended person stops receiving alerts.</p>

        {loading ? (
          <p className="muted" role="status">Loading trusted friends…</p>
        ) : !loaded ? (
          <div className="empty-state">
            <p className="muted">Your trusted friends could not be loaded.</p>
            <div className="form-actions">
              <button type="button" className="secondary" onClick={loadSettings}>Try again</button>
            </div>
          </div>
        ) : trusted.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><Users aria-hidden="true" /></div>
            <h2>No trusted friends yet</h2>
            <p className="muted">
              Add a friend here so they can receive your SOS alerts and live location in an emergency.
            </p>
          </div>
        ) : (
          <div className="people">
            {trusted.map((t) => (
              <div className="person" key={t.id}>
                <UserAvatar user={t} small />
                <div className="person-text">
                  <strong>{t.name ?? 'Friend'}</strong>
                  <div className="muted">{t.department ?? ''}</div>
                </div>
                <div className="person-actions">
                  <button type="button" className="danger" onClick={() => remove(t.id)} disabled={busy}>
                    <Trash2 size={15} /> Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {!loaded ? null : friends.length === 0 ? (
          <div className="empty-state">
            <p className="muted">You have no friends to add yet. Find friends first, then choose one here.</p>
            <div className="form-actions">
              <Link to="/friends" className="btn secondary">Find friends</Link>
            </div>
          </div>
        ) : full ? (
          <p className="muted small">You have reached the limit of {MAX_TRUSTED}. Remove someone to add another.</p>
        ) : candidates.length === 0 ? (
          <p className="muted small">All your friends are already trusted friends.</p>
        ) : (
          <div className="friend-search-row" style={{ marginTop: 12 }}>
            <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Choose a friend">
              <option value="">Choose a friend…</option>
              {candidates.map((f) => <option key={f.user.id} value={f.user.id}>{f.user.name ?? 'Friend'}</option>)}
            </select>
            <button type="button" onClick={add} disabled={busy || !pick}><Plus size={16} /> Add</button>
          </div>
        )}
      </section>

      <section className="panel">
        <h2><Phone size={18} /> Your phone number</h2>
        <p className="muted small">Optional. Only your trusted friends see it, and only while you have an alert active, so they can call you.</p>
        <form onSubmit={submitPhone}>
          <label>Phone
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              placeholder="+8801XXXXXXXXX"
              pattern="\+?[0-9]{7,15}"
              title="Digits only, with an optional + at the start"
              required
            />
          </label>
          <div className="form-actions">
            <button type="submit" disabled={busy}><Save size={16} /> Save number</button>
          </div>
        </form>
      </section>

      <section className="panel">
        <h2><MapPin size={18} /> Location sharing</h2>
        {loading && !loaded ? (
          <p className="muted" role="status">Loading location sharing…</p>
        ) : !loaded ? null : loc?.checkIn ? (
          <>
            <p className="summary-line">
              <MapPin size={18} />
              <span>
                Sharing {loc.checkIn.buildingName}{loc.checkIn.room ? ` · ${loc.checkIn.room}` : ''} until {untilText(loc.checkIn.expiresAt)}
              </span>
            </p>
            <div className="form-actions">
              <button type="button" className="secondary" onClick={stop} disabled={busy}><X size={16} /> Stop sharing</button>
            </div>
          </>
        ) : (
          <p className="muted">You are not sharing your location. Check in from <Link to="/">Home</Link> when you want to.</p>
        )}
        <p className="muted small">Location is only shared when you check in, and ends by itself. There is no continuous tracking.</p>
      </section>

      <div className="link-row">
        <Link to="/privacy" className="btn secondary">Back to User Privacy</Link>
      </div>
    </div>
  );
}