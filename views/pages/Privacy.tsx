import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  BookOpen,
  CalendarCheck,
  ChevronRight,
  CircleCheck,
  EyeOff,
  Ghost,
  HandHeart,
  ShieldCheck,
  ToggleRight,
  UserRound,
  ShieldAlert,
} from 'lucide-react';
import BlockedUsers from '../components/BlockedUsers';
import { useAuth } from '../../controllers/client/context/AuthContext';
import { errorMessage } from '../../controllers/client/services/api';
import { updatePrivacy } from '../../controllers/client/services/privacyApi';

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

  const overview = !ghostPage && !blockedPage;

  return (
    <div>
      <div className="page-head">
        <div>
          {!overview && (
            <nav className="crumbs" aria-label="Breadcrumb">
              <Link to="/privacy">User Privacy</Link>
              <ChevronRight size={14} />
              <span aria-current="page">{pageTitle}</span>
            </nav>
          )}
          <h1>{pageTitle}</h1>
          {overview && <p className="page-sub">Privacy &amp; visibility settings for your Meetly account.</p>}
        </div>
        {ghost && <span className="ghost-status"><Ghost size={15} /> Ghost Mode is on</span>}
      </div>

      {overview && (
        <div className="setting-list">
          <Link to="/privacy/ghost-mode" className="setting-link">
            <span className="setting-icon"><Ghost size={20} /></span>
            <span className="setting-text">
              <strong>Ghost Mode {ghost ? <span className="badge">On</span> : <span className="badge gray">Off</span>}</strong>
              <span className="muted small">Hide your free time and pause incoming pokes for a while.</span>
            </span>
            <ChevronRight size={18} />
          </Link>
          <Link to="/privacy/blocked-users" className="setting-link">
            <span className="setting-icon"><Ban size={20} /></span>
            <span className="setting-text">
              <strong>Blocked users</strong>
              <span className="muted small">See who you blocked, and unblock them.</span>
            </span>
            <ChevronRight size={18} />
          </Link>
          <Link to="/privacy/routine-sharing" className="setting-link">
            <span className="setting-icon"><CalendarCheck size={20} /></span>
            <span className="setting-text">
              <strong>Routine sharing</strong>
              <span className="muted small">Choose who can see your routine, and how much of it.</span>
            </span>
            <ChevronRight size={18} />
          </Link>
                    <Link to="/privacy/safety" className="setting-link">
            <span className="setting-icon"><ShieldAlert size={20} /></span>
            <span className="setting-text">
              <strong>Safety &amp; location</strong>
              <span className="muted small">Choose trusted friends for SOS alerts and manage location sharing.</span>
            </span>
            <ChevronRight size={18} />
          </Link>
        </div>
      )}

      {blockedPage && <BlockedUsers />}

      {ghostPage && <section className="panel ghost-card" id="ghost-mode">
        <div className="ghost-head">
          <div>
            <h2><Ghost size={20} /> Ghost Mode</h2>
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
          {ghost ? <EyeOff size={18} /> : <CircleCheck size={18} />}
          <span>
            {ghost
              ? 'You are currently invisible to others. You appear offline, and friends cannot see your free time or send you pokes.'
              : 'You are visible to friends. They can see when you are free and send you pokes.'}
          </span>
        </div>

        {error && <p className="error">{error}</p>}
        {message && <p className="success-note">{message}</p>}

        <div className="ghost-grid">
          <div className="ghost-item">
            <strong><EyeOff size={17} /> Hides your free slots</strong>
            <p className="muted small">
              Friends cannot see when you are free or match you in “Who is free with me” and common-slot lookups.
            </p>
          </div>
          <div className="ghost-item">
            <strong><HandHeart size={17} /> Blocks incoming pokes</strong>
            <p className="muted small">
              Since others do not see you as available, they cannot send you hangout, lunch, or study pokes while Ghost Mode is on.
            </p>
          </div>
          <div className="ghost-item">
            <strong><BookOpen size={17} /> You can still browse</strong>
            <p className="muted small">
              Use Meetly normally — check your own routine, read campus notices, browse friends, and send your own pokes.
            </p>
          </div>
          <div className="ghost-item">
            <strong><ToggleRight size={17} /> Easy on/off toggle</strong>
            <p className="muted small">
              Flip it on during exams, busy days, or when you just want to be on campus alone — and turn it off whenever you want to be seen again.
            </p>
          </div>
        </div>

        <div className="ghost-note">
          <strong><ShieldCheck size={17} /> Voluntary, not a block</strong>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Ghost Mode is completely user-controlled. Unlike a block or suspension from an admin, it does not restrict your access or delete your account — admins can still see that your account exists and manage it from the admin panel.
          </p>
        </div>
      </section>}

      <div className="link-row">
        {!overview && <Link to="/privacy" className="btn secondary"><ArrowLeft size={16} /> Back to User Privacy</Link>}
        <Link to="/profile" className="btn secondary"><UserRound size={16} /> Profile</Link>
      </div>
    </div>
  );
}
