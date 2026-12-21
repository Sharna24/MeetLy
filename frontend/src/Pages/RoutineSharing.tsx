import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon, { IconName } from '../components/Icon';
import { errorMessage } from '../services/api';
import { getFriends } from '../services/friendsApi';
import { getRoutineSharing, saveRoutineSharing } from '../services/sharingApi';
import { FriendRow } from '../types/friends';
import { RoutineDetail, RoutineSharing as Settings, RoutineVisibility } from '../types/sharing';

const WHO: { value: RoutineVisibility; label: string; icon: IconName; hint: string }[] = [
  { value: 'friends', label: 'All friends', icon: 'users', hint: 'Every friend can see it.' },
  { value: 'selected', label: 'Selected friends', icon: 'check-circle', hint: 'Only the friends you tick below.' },
  { value: 'nobody', label: 'Nobody', icon: 'eye-off', hint: 'Your routine and your free time stay private. Friends cannot plan a time with you.' },
];

const WHAT: { value: RoutineDetail; label: string; icon: IconName; hint: string }[] = [
  { value: 'busy', label: 'Only busy / free', icon: 'square', hint: 'Friends see when you are busy, but not which class.' },
  { value: 'details', label: 'Class details', icon: 'book', hint: 'Friends also see the course, section and room.' },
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
          <div className="muted small">
            <Icon name="lock" size={13} /> User Privacy › <Icon name="calendar" size={13} /> Routine sharing
          </div>
          <h1>Routine sharing</h1>
        </div>
      </div>
      <p className="muted">Choose who can see your routine, and how much of it they see.</p>

      <section className="panel">
        <h2>Who can see my routine?</h2>
        <div className="choice-list" role="radiogroup" aria-label="Who can see my routine">
          {WHO.map((o) => (
            <label key={o.value} className={`choice ${settings.visibility === o.value ? 'on' : ''}`}>
              <input type="radio" name="who" checked={settings.visibility === o.value} onChange={() => change({ visibility: o.value })} />
              <span><strong><Icon name={o.icon} size={15} /> {o.label}</strong><br /><span className="muted small">{o.hint}</span></span>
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
                <span><strong><Icon name={o.icon} size={15} /> {o.label}</strong><br /><span className="muted small">{o.hint}</span></span>
              </label>
            ))}
          </div>
        </section>
      )}

      <section className="panel">
        <p><strong>{summary(settings, settings.friendIds.length)}</strong></p>
        <p className="muted small"><Icon name="ghost" size={14} /> Ghost Mode still hides everything while it is on.</p>
        <button disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        {error && <p className="error">{error}</p>}
        {message && <p className="success-note">{message}</p>}
      </section>

      <div className="ghost-links">
        <Link to="/privacy">← Back to User Privacy</Link>
        <Link to="/routine"><Icon name="calendar" size={15} /> My routine</Link>
      </div>
    </div>
  );
}
