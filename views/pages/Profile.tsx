import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Award, Check, Ghost, Pencil, Save, Trash2, TriangleAlert, X } from 'lucide-react';
import { useAuth } from '../../controllers/client/context/AuthContext';
import { api, errorMessage } from '../../controllers/client/services/api';
import { acceptBadgeRequest, declineBadgeRequest, getMyBadgeRequests } from '../../controllers/client/services/badgesApi';
import { BadgeRequestItem } from '../../models/types/badges';
import { User } from '../../models/types/user';
import ProfilePosts from '../components/ProfilePosts';

export default function Profile() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [department, setDepartment] = useState(user?.department ?? '');
  const [studentId, setStudentId] = useState(user?.studentId ?? '');
  const [officeRoom, setOfficeRoom] = useState(user?.officeRoom ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false); // the "Delete your profile?" popup
  const [badgeRequests, setBadgeRequests] = useState<BadgeRequestItem[]>([]);
  const [badgeBusyId, setBadgeBusyId] = useState<string | null>(null);
  const [badgeNotice, setBadgeNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const loadBadgeRequests = useCallback(async () => {
    try {
      const items = await getMyBadgeRequests();
      setBadgeRequests(items);
    } catch {
      // Leave badge offers empty if the request fails; profile remains usable.
    }
  }, []);

  useEffect(() => {
    if (user?.id) void loadBadgeRequests();
  }, [user?.id, loadBadgeRequests]);

  async function respondToBadge(req: BadgeRequestItem, accept: boolean) {
    setBadgeBusyId(req.id);
    setBadgeNotice(null);
    try {
      if (accept) {
        const res = await acceptBadgeRequest(req.id);
        setUser(res.user);
        setBadgeNotice({ tone: 'ok', text: `You accepted the "${req.title}" badge. It is now shown on your profile.` });
      } else {
        await declineBadgeRequest(req.id);
        setBadgeNotice({ tone: 'ok', text: `You declined the "${req.title}" badge request.` });
      }
      setBadgeRequests((prev) => prev.filter((item) => item.id !== req.id));
    } catch (err) {
      setBadgeNotice({ tone: 'err', text: errorMessage(err, 'Could not respond to badge request') });
    } finally {
      setBadgeBusyId(null);
    }
  }

  if (!user) return null;

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const payload = user?.role === 'faculty'
        ? { department, studentId, officeRoom, bio }
        : { department, studentId, bio };
      const response = await api.patch<User>('/users/me', payload);
      setUser(response.data);
      setEditing(false);
    } catch (err) {
      setError(errorMessage(err, 'Could not save your profile'));
    } finally {
      setBusy(false);
    }
  }

  async function deleteProfile() {
    setError('');
    setBusy(true);
    try {
      await api.delete('/users/me');
      setUser(null);
      navigate('/login', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Could not delete your profile'));
    } finally {
      setBusy(false);
    }
  }

  function cancelEditing() {
    setDepartment(user?.department ?? '');
    setStudentId(user?.studentId ?? '');
    setOfficeRoom(user?.officeRoom ?? '');
    setBio(user?.bio ?? '');
    setError('');
    setEditing(false);
  }

  const initial = (user.name || user.email).charAt(0).toUpperCase();

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Your profile</h1>
          <p className="page-sub">How you appear to friends on Meetly.</p>
        </div>
      </div>

      {badgeNotice && (
        <div
          className="panel"
          role="status"
          style={{
            marginBottom: 16,
            padding: '12px 16px',
            borderColor: badgeNotice.tone === 'ok' ? '#86efac' : '#fecaca',
            background: badgeNotice.tone === 'ok' ? '#f0fdf4' : '#fef2f2',
            color: badgeNotice.tone === 'ok' ? '#166534' : '#991b1b',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: '0.92rem',
            fontWeight: 500,
          }}
        >
          {badgeNotice.tone === 'ok' ? <Check size={18} /> : <TriangleAlert size={18} />}
          <span>{badgeNotice.text}</span>
        </div>
      )}

      {badgeRequests.length > 0 && (
        <div
          className="panel"
          style={{
            marginBottom: 16,
            borderColor: '#fde68a',
            background: 'linear-gradient(180deg, #fffbeb 0%, #ffffff 100%)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: '#fef3c7',
                color: '#b45309',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Award size={18} />
            </span>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.02rem' }}>
                {badgeRequests.length === 1 ? 'You have a new badge request' : `You have ${badgeRequests.length} new badge requests`}
              </h2>
              <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.85rem' }}>
                Accept a badge to display it next to your name on your profile.
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gap: 10 }}>
            {badgeRequests.map((req) => {
              const isBusy = badgeBusyId === req.id;
              return (
                <div
                  key={req.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                    padding: '12px 14px',
                    borderRadius: 10,
                    background: '#ffffff',
                    border: '1px solid #fde68a',
                  }}
                >
                  <div style={{ minWidth: 200, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '3px 10px',
                          borderRadius: 999,
                          background: '#fef3c7',
                          color: '#92400e',
                          border: '1px solid #fde68a',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                        }}
                      >
                        <Award size={13} />
                        {req.title}
                      </span>
                      <span className="badge capitalize" style={{ fontSize: '0.72rem' }}>
                        {req.category}
                      </span>
                    </div>
                    {req.reason && (
                      <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: '#374151' }}>
                        {req.reason}
                      </p>
                    )}
                    <div className="muted" style={{ marginTop: 4, fontSize: '0.78rem' }}>
                      Offered by {req.awardedBy?.name || req.awardedBy?.email || 'Admin'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void respondToBadge(req, true)}
                    >
                      <Check size={15} /> {isBusy ? 'Updating…' : 'Accept badge'}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={isBusy}
                      onClick={() => void respondToBadge(req, false)}
                    >
                      <X size={15} /> Decline
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="panel">
        <div className="profile-head">
          {user.avatarUrl ? (
            <img className="avatar lg" src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />
          ) : (
            <div className="avatar lg initial">{initial}</div>
          )}
          <div className="profile-who">
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span>{user.name}</span>
              {user.badgeTitle && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '3px 10px',
                    borderRadius: 999,
                    background: '#fef3c7',
                    color: '#92400e',
                    border: '1px solid #fde68a',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    lineHeight: 1.2,
                  }}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="8" r="6" />
                    <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
                  </svg>
                  {user.badgeTitle}
                </span>
              )}
            </h2>
            <div className="muted">{user.email}</div>
            <div className="profile-tags">
              <span className="badge capitalize">{user.role}</span>
              {user.role === 'faculty' && !user.isVerified && <span className="badge pink">Waiting for admin verification</span>}
              {user.ghostMode && <span className="tag ghost"><Ghost /> Ghost Mode</span>}
            </div>
          </div>
        </div>

        {editing ? (
          <form onSubmit={saveProfile}>
            <label>Department
              <input value={department} onChange={(e) => setDepartment(e.target.value)} maxLength={100} required />
            </label>
            <label>{user.role === 'faculty' ? 'Faculty initial' : 'Student ID'}
              <input value={studentId} onChange={(e) => setStudentId(e.target.value)} maxLength={30} />
            </label>
            {user.role === 'faculty' && (
            <label>Office / desk room
              <input
                value={officeRoom}
                onChange={(e) => setOfficeRoom(e.target.value)}
                placeholder="e.g. 04F-12A (4th floor)"
                maxLength={30}
              />
            </label>
          )}
          <label>Bio
              <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={280} rows={3} />
            </label>
            {error && <p className="error">{error}</p>}
            <div className="form-actions">
              <button type="submit" disabled={busy}><Save size={16} /> {busy ? 'Saving…' : 'Save changes'}</button>
              <button type="button" className="secondary" onClick={cancelEditing} disabled={busy}>Cancel</button>
            </div>
          </form>
        ) : (
          <>
            <ul className="info">
              <li><span>Department</span> {user.department || '-'}</li>
              <li><span>{user.role === 'faculty' ? 'Initial' : 'Student ID'}</span> {user.studentId || '-'}</li>
              {user.role === 'faculty' && (
              <li><span>Office room</span> {user.officeRoom || '-'}</li>
            )}
            <li><span>Bio</span> {user.bio || '-'}</li>
              <li>
                <span>Ghost Mode</span> {user.ghostMode ? 'On' : 'Off'} ·{' '}
                <Link to="/privacy/ghost-mode">Manage privacy</Link>
              </li>
              <li>
                <span>Blocked users</span>{' '}
                <Link to="/privacy/blocked-users">Manage blocked users</Link>
              </li>
            </ul>
            {error && <p className="error">{error}</p>}
            <div className="form-actions">
              <button type="button" onClick={() => { setError(''); setEditing(true); }}><Pencil size={16} /> Edit profile</button>
              <button type="button" className="danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
                <Trash2 size={16} /> {busy ? 'Deleting…' : 'Delete profile'}
              </button>
            </div>
          </>
        )}
      </div>

      <ProfilePosts userId={user.id} isOwn />
      {confirmDelete && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setConfirmDelete(false);
          }}
        >
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-profile-title" aria-describedby="delete-profile-text">
            <div className="modal-head">
              <div className="modal-icon tone-red"><TriangleAlert size={24} /></div>
              <button type="button" className="modal-x" aria-label="Close" onClick={() => setConfirmDelete(false)} disabled={busy}>
                <X size={18} />
              </button>
            </div>
            <h2 id="delete-profile-title" style={{ margin: '0 0 6px', fontSize: '1.2rem' }}>Delete your profile?</h2>
            <p id="delete-profile-text" className="muted">
              This permanently deletes your Meetly profile. It cannot be undone.
            </p>
            {error && <p className="error">{error}</p>}
            <div className="modal-actions">
              <button type="button" className="secondary" onClick={() => setConfirmDelete(false)} disabled={busy} autoFocus>
                Keep my profile
              </button>
              <button type="button" className="danger-solid" onClick={deleteProfile} disabled={busy}>
                <Trash2 size={16} /> {busy ? 'Deleting…' : 'Delete permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
