import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Ghost, Pencil, Save, Trash2, TriangleAlert, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, errorMessage } from '../services/api';
import { User } from '../types/user';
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

      <div className="panel">
        <div className="profile-head">
          {user.avatarUrl ? (
            <img className="avatar lg" src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />
          ) : (
            <div className="avatar lg initial">{initial}</div>
          )}
          <div className="profile-who">
            <h2>{user.name}</h2>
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
