import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import BlockedUsers from '../components/BlockedUsers';
import Icon from '../components/Icon';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../services/api';
import { updatePrivacy } from '../services/privacyApi';

export default function Privacy() {
  const { user, setUser } = useAuth();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  if (!user) return null;

  const ghost = user.ghostMode === true;
  const ghostPage = location.pathname.endsWith('/ghost-mode');
  const blockedPage = location.pathname.endsWith('/blocked-users');
  const pageTitle = ghostPage ? 'Ghost Mode' : blockedPage ? 'Blocked users' : 'User Privacy';

  async function toggleGhost() {
    if (busy) return;
    const next = !ghost;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const updated = await updatePrivacy(next);
      setUser(updated);
      setMessage(
        next
          ? 'Ghost Mode is on. Your free slots are hidden and incoming pokes are blocked.'
          : 'Ghost Mode is off. Your friends can see your free time and send you pokes again.',
      );
    } catch (e) {
      setError(errorMessage(e, 'Could not change Ghost Mode. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="muted small">
            <Icon name="lock" size={13} /> User Privacy
            {ghostPage && <><span> › </span><Icon name="ghost" size={13} /> Ghost Mode</>}
            {blockedPage && <><span> › </span><Icon name="ban" size={13} /> Blocked users</>}
          </div>
          <h1>{pageTitle}</h1>
        </div>
        {ghost && <span className="ghost-status"><Icon name="ghost" size={14} /> Ghost Mode is ON</span>}
      </div>

      <p className="muted">Privacy &amp; visibility settings for your Meetly account.</p>

      {blockedPage && <BlockedUsers />}

      {!blockedPage && <section className="panel ghost-card" id="ghost-mode">
        <div className="ghost-head">
          <div>
            <h2><Icon name="ghost" size={20} /> Ghost Mode</h2>
            <p className="muted small" style={{ margin: 0 }}>
              Temporarily disappear from other users' visibility — without logging out or deleting your account.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={ghost}
            aria-label="Toggle Ghost Mode"
            className={`ghost-switch ${ghost ? 'on' : ''}`}
            disabled={busy}
            onClick={toggleGhost}
          >
            <span className="ghost-track"><span className="ghost-knob" /></span>
            <span>{busy ? 'Saving…' : ghost ? 'On' : 'Off'}</span>
          </button>
        </div>

        <div className={`ghost-state ${ghost ? 'on' : ''}`}>
          {ghost
            ? 'You are currently invisible to others. You appear offline, and friends cannot see your free time or send you pokes.'
            : 'You are visible to friends. They can see when you are free and send you pokes.'}
        </div>

        {error && <p className="error">{error}</p>}
        {message && <p className="success-note">{message}</p>}

        <div className="ghost-grid">
          <div className="ghost-item">
            <strong><Icon name="eye-off" size={16} /> Hides your free slots</strong>
            <p className="muted small">
              Friends cannot see when you are free or match you in “Who is free with me” and common-slot lookups.
            </p>
          </div>
          <div className="ghost-item">
            <strong><Icon name="mail" size={16} /> Blocks incoming pokes</strong>
            <p className="muted small">
              Since others do not see you as available, they cannot send you hangout, lunch, or study pokes while Ghost Mode is on.
            </p>
          </div>
          <div className="ghost-item">
            <strong><Icon name="book" size={16} /> You can still browse</strong>
            <p className="muted small">
              Use Meetly normally — check your own routine, read campus notices, browse friends, and send your own pokes.
            </p>
          </div>
          <div className="ghost-item">
            <strong><Icon name="toggle" size={16} /> Easy on/off toggle</strong>
            <p className="muted small">
              Flip it on during exams, busy days, or when you just want to be on campus alone — and turn it off whenever you want to be seen again.
            </p>
          </div>
        </div>

        <div className="ghost-note">
          <strong><Icon name="shield" size={16} /> Voluntary, not a block</strong>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Ghost Mode is completely user-controlled. Unlike a block or suspension from an admin, it does not restrict your access or delete your account — admins can still see that your account exists and manage it from the admin panel.
          </p>
        </div>
      </section>}

      <div className="ghost-links">
        {ghostPage && <Link to="/privacy">← Back to User Privacy</Link>}
        {blockedPage && <Link to="/privacy">← Back to User Privacy</Link>}
        {!ghostPage && !blockedPage && (
          <>
            <Link to="/privacy/ghost-mode"><Icon name="ghost" size={15} /> Open Ghost Mode →</Link>
            <Link to="/privacy/blocked-users"><Icon name="ban" size={15} /> Blocked users →</Link>
            <Link to="/privacy/routine-sharing"><Icon name="calendar" size={15} /> Routine sharing →</Link>
          </>
        )}
        {!blockedPage && <Link to="/profile">Profile</Link>}
      </div>
    </div>
  );
}
