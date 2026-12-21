import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, UserRound } from 'lucide-react';
import { useAuth } from '../../controllers/client/context/AuthContext';
import { api, errorMessage } from '../../controllers/client/services/api';
import { User } from '../../models/types/user';

export default function SetupProfile() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [department, setDepartment] = useState(user?.department ?? '');
  const [studentId, setStudentId] = useState(user?.studentId ?? '');
  const [officeRoom, setOfficeRoom] = useState(user?.officeRoom ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const idLabel = user?.role === 'faculty' ? 'Faculty initial' : 'Student ID';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = user?.role === 'faculty'
        ? { department, studentId, officeRoom, bio }
        : { department, studentId, bio };
      const r = await api.patch<User>('/users/me', payload);
      setUser(r.data);
      navigate('/');
    } catch (err) {
      setError(errorMessage(err, 'Could not save your profile'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="card auth-card" onSubmit={submit}>
      <span className="auth-step"><UserRound size={14} /> One last step</span>
      <h1>Complete your profile</h1>
      <p className="muted" style={{ margin: '0 0 8px' }}>Tell your classmates who you are. You can change this later.</p>
      <div className="row profile-mini">
        {user?.avatarUrl && <img className="avatar" src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />}
        <div>
          <strong>{user?.name}</strong>
          <div className="muted small">{user?.email}</div>
        </div>
      </div>

      <label>Department
        <input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="e.g. CSE" required />
      </label>
      <label>{idLabel}
        <input value={studentId} onChange={(e) => setStudentId(e.target.value)} />
      </label>
      {user?.role === 'faculty' && (
        <label>Office / desk room (optional)
          <input
            value={officeRoom}
            onChange={(e) => setOfficeRoom(e.target.value)}
            placeholder="e.g. 04F-12A (4th floor)"
            maxLength={30}
          />
        </label>
      )}
      <label>Bio (optional)
        <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={280} rows={3} />
      </label>

      {error && <p className="error">{error}</p>}
      <button type="submit" className="block" disabled={saving}>{saving ? 'Saving…' : 'Save and continue'} <ArrowRight size={16} /></button>
    </form>
  );
}
