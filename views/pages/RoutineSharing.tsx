import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen, CalendarDays, ChevronRight, EyeOff, Ghost, ListChecks, LucideIcon, Save, SquareDashed, Users } from 'lucide-react';
import { errorMessage } from '../../controllers/client/services/api';
import { getFriends } from '../../controllers/client/services/friendsApi';
import { getRoutineSharing, saveRoutineSharing } from '../../controllers/client/services/sharingApi';
import { FriendRow } from '../../models/types/friends';
import { RoutineDetail, RoutineSharing as Settings, RoutineVisibility } from '../../models/types/sharing';

const WHO: { value: RoutineVisibility; label: string; hint: string; icon: LucideIcon }[] = [
  { value: 'friends', label: 'All friends', hint: 'Every friend can see it.', icon: Users },
  { value: 'selected', label: 'Selected friends', hint: 'Only the friends you tick below.', icon: ListChecks },
  { value: 'nobody', label: 'Nobody', hint: 'Your routine and your free time stay private. Friends cannot plan a time with you.', icon: EyeOff },
];

const WHAT: { value: RoutineDetail; label: string; hint: string; icon: LucideIcon }[] = [
  { value: 'busy', label: 'Only busy / free', hint: 'Friends see when you are busy, but not which class.', icon: SquareDashed },
  { value: 'details', label: 'Class details', hint: 'Friends also see the course, section and room.', icon: BookOpen },
];

// The settings in one plain sentence.
function summary(s: Settings, friendCount: number) {
  if (s.visibility === 'nobody') return 'Nobody can see your routine or when you are free.';
  const who = s.visibility === 'friends' ? 'All your friends' : `${friendCount} selected ${friendCount === 1 ? 'friend' : 'friends'}`;
  return s.detail === 'details'
    ? `${who} can see your classes (course, section, room) and when you are free.`
    : `${who} can see when you are busy or free, but not your classes.`;
}

// R4: choose who sees your routine (all friends, selected friends, nobody) and how much they see.
export default function RoutineSharing() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    Promise.all([getRoutineSharing(), getFriends()])
      .then(([s, f]) => {
        setSettings(s);
        setFriends(f.friends);
      })
      .catch((e) => setError(errorMessage(e, 'Could not load your sharing settings')));
  }, []);

  if (!settings) return error ? <p className="error">{error}</p> : <p className="center muted">Loading…</p>;

  const change = (next: Partial<Settings>) => {
    setSettings({ ...settings, ...next });
    setMessage('');
  };
  const toggleFriend = (id: string) =>
    change({
      friendIds: settings.friendIds.includes(id) ? settings.friendIds.filter((x) => x !== id) : [...settings.friendIds, id],
    });

  async function save() {
    if (!settings) return;
    if (settings.visibility === 'selected' && settings.friendIds.length === 0) {
      return setError('Tick at least one friend, or choose "Nobody".');
    }
    setBusy(true);
    setError('');
    try {
      setSettings(await saveRoutineSharing(settings));
      setMessage('Saved. Your friends now see exactly this.');
    } catch (e) {
      setError(errorMessage(e, 'Could not save your settings'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link to="/privacy">User Privacy</Link>
            <ChevronRight size={14} />
            <span aria-current="page">Routine sharing</span>
          </nav>
          <h1>Routine sharing</h1>
          <p className="page-sub">Choose who can see your routine, and how much of it they see.</p>
        </div>
      </div>

      <section className="panel">
        <h2>Who can see my routine?</h2>
        <div className="choice-list" role="radiogroup" aria-label="Who can see my routine">
          {WHO.map((o) => (
            <label key={o.value} className={`choice ${settings.visibility === o.value ? 'on' : ''}`}>
              <input type="radio" name="who" checked={settings.visibility === o.value} onChange={() => change({ visibility: o.value })} />
              <span className="choice-icon"><o.icon size={18} /></span>
              <span className="choice-text"><strong>{o.label}</strong><span className="muted small">{o.hint}</span></span>
            </label>
          ))}
        </div>

        {settings.visibility === 'selected' && (
          <div className="share-friends">
            {friends.length === 0 ? (
              <p className="muted small">You have no friends yet. <Link to="/friends">Find some</Link>.</p>
            ) : (
              friends.map((f) => (
                <label key={f.user.id} className={`pick ${settings.friendIds.includes(f.user.id) ? 'on' : ''}`}>
                  <input type="checkbox" checked={settings.friendIds.includes(f.user.id)} onChange={() => toggleFriend(f.user.id)} />
                  {f.user.name || f.user.email}
                </label>
              ))
            )}
          </div>
        )}
      </section>

      {settings.visibility !== 'nobody' && (
        <section className="panel">
          <h2>What do they see?</h2>
          <div className="choice-list" role="radiogroup" aria-label="What friends see">
            {WHAT.map((o) => (
              <label key={o.value} className={`choice ${settings.detail === o.value ? 'on' : ''}`}>
                <input type="radio" name="what" checked={settings.detail === o.value} onChange={() => change({ detail: o.value })} />
                <span className="choice-icon"><o.icon size={18} /></span>
                <span className="choice-text"><strong>{o.label}</strong><span className="muted small">{o.hint}</span></span>
              </label>
            ))}
          </div>
        </section>
      )}

      <section className="panel">
        <p className="summary-line"><Users size={18} /> {summary(settings, settings.friendIds.length)}</p>
        <p className="muted small composer-note"><Ghost size={14} /> Ghost Mode still hides everything while it is on.</p>
        <div className="form-actions">
          <button disabled={busy} onClick={save}><Save size={16} /> {busy ? 'Saving…' : 'Save'}</button>
        </div>
        {error && <p className="error">{error}</p>}
        {message && <p className="success-note">{message}</p>}
      </section>

      <div className="link-row">
        <Link to="/privacy" className="btn secondary"><ArrowLeft size={16} /> Back to User Privacy</Link>
        <Link to="/routine" className="btn secondary"><CalendarDays size={16} /> My routine</Link>
      </div>
    </div>
  );
}
