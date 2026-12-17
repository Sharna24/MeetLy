import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api, errorMessage } from '../../services/api';
import { User } from '../../types/user';

export default function AdminProfilePage() {
  const { user, setUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Keep the form in sync if the logged-in user changes (e.g. after saving).
  useEffect(() => {
    if (!editing && user) {
      setName(user.name || '');
      setDepartment(user.department || '');
      setBio(user.bio || '');
    }
  }, [user, editing]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const { data } = await api.patch<User>('/admin/profile', { name, department, bio });
      setUser(data);
      setName(data.name || '');
      setDepartment(data.department || '');
      setBio(data.bio || '');
      setMessage('Profile updated!');
      setEditing(false);
    } catch (err) {
      setError(errorMessage(err, 'Could not update profile. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        background: '#ffffff',
        border: '1px solid #fbcfe8',
        borderRadius: 16,
        padding: 24,
        maxWidth: 640,
        boxShadow: '0 4px 16px rgba(219, 39, 119, 0.06)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 16,
          marginBottom: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: '#fce7f3',
              color: '#be185d',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 28,
              fontWeight: 700,
              border: '2px solid #f9a8d4',
            }}
          >
            {(name || user?.name || 'A')[0].toUpperCase()}
          </div>
          <div>
            <h3 style={{ margin: 0, color: '#9d174d' }}>{user?.name || name || 'Admin'}</h3>
            <div style={{ color: '#be185d', fontSize: 14 }}>{user?.email}</div>
            <span
              style={{
                display: 'inline-block',
                marginTop: 6,
                padding: '2px 10px',
                borderRadius: 999,
                background: '#fce7f3',
                color: '#be185d',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              Administrator
            </span>
          </div>
        </div>

        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            style={{
              padding: '8px 16px',
              borderRadius: 10,
              border: 'none',
              background: '#db2777',
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            Update Info
          </button>
        )}
      </div>

      {message && (
        <div
          style={{
            marginBottom: 16,
            padding: '10px 12px',
            borderRadius: 10,
            background: '#fdf2f8',
            border: '1px solid #f9a8d4',
            color: '#9d174d',
            fontSize: 13,
          }}
        >
          {message}
        </div>
      )}

      {error && (
        <div
          style={{
            marginBottom: 16,
            padding: '10px 12px',
            borderRadius: 10,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {!editing ? (
        <div style={{ display: 'grid', gap: 12, fontSize: 14, color: '#831843' }}>
          <div>
            <strong>Name:</strong> {user?.name || '—'}
          </div>
          <div>
            <strong>Role:</strong> {user?.role}
          </div>
          <div>
            <strong>Department:</strong> {user?.department || '—'}
          </div>
          <div>
            <strong>Bio:</strong> {user?.bio || 'No bio added yet.'}
          </div>
          <div>
            <strong>Account Status:</strong> {user?.status === 'blocked' ? 'Blocked' : 'Active'}
          </div>
        </div>
      ) : (
        <form onSubmit={handleSave} style={{ display: 'grid', gap: 14 }}>
          <label style={{ display: 'grid', gap: 6, fontSize: 13, color: '#9d174d', fontWeight: 600 }}>
            Name
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              style={{
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid #f9a8d4',
                outline: 'none',
                fontSize: 14,
              }}
            />
          </label>

          <label style={{ display: 'grid', gap: 6, fontSize: 13, color: '#9d174d', fontWeight: 600 }}>
            Department
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              maxLength={100}
              style={{
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid #f9a8d4',
                outline: 'none',
                fontSize: 14,
              }}
            />
          </label>

          <label style={{ display: 'grid', gap: 6, fontSize: 13, color: '#9d174d', fontWeight: 600 }}>
            Bio
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={3}
              maxLength={280}
              style={{
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid #f9a8d4',
                outline: 'none',
                fontSize: 14,
                resize: 'vertical',
              }}
            />
          </label>

          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button
              type="submit"
              disabled={saving}
              style={{
                padding: '8px 16px',
                borderRadius: 10,
                border: 'none',
                background: '#db2777',
                color: '#ffffff',
                fontWeight: 600,
                cursor: 'pointer',
                fontSize: 13,
              }}
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setError('');
                setName(user?.name || '');
                setDepartment(user?.department || '');
                setBio(user?.bio || '');
              }}
              style={{
                padding: '8px 16px',
                borderRadius: 10,
                border: '1px solid #f9a8d4',
                background: '#fff5f7',
                color: '#be185d',
                fontWeight: 600,
                cursor: 'pointer',
                fontSize: 13,
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
