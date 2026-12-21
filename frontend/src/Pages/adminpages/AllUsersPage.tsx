import { useCallback, useEffect, useState } from 'react';
import { Ghost } from 'lucide-react';
import { api, errorMessage } from '../../services/api';

interface UserRow {
  id: string;
  name: string | null;
  email: string;
  department: string | null;
  role: string;
  status: string;
  isVerified: boolean;
  warningCount: number;
  blockCount: number;
  badgeTitle: string | null;
  ghostMode?: boolean;
}

export default function AllUsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [filter, setFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const { data } = await api.get('/admin/dashboard');
      setUsers(data.allUsers || []);
    } catch (e) {
      setError(errorMessage(e, 'Could not load users.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const runAction = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError('');
    try {
      await action();
      await loadData();
    } catch (e) {
      setError(errorMessage(e, fallback));
    } finally {
      setBusy(false);
    }
  };

  const handleWarn = async (id: string) => {
    const message = window.prompt('Enter warning message for this user:');
    if (!message || !message.trim()) return;
    await runAction(
      () => api.patch(`/admin/users/${id}/warn`, { message: message.trim(), category: 'Policy Warning' }),
      'Could not warn user.',
    );
  };

  const handleToggleBlock = async (user: UserRow) => {
    const blocking = user.status !== 'blocked';
    let reason: string | undefined;
    if (blocking) {
      const input = window.prompt(
        `Reason for blocking ${user.name || user.email} (shown to admins during block review):`,
        '',
      );
      if (input === null) return; // cancelled
      reason = input.trim() || undefined;
    }
    await runAction(
      () =>
        blocking
          ? api.patch(`/admin/users/${user.id}/block`, reason ? { reason } : {})
          : api.patch(`/admin/users/${user.id}/unblock`),
      blocking ? 'Could not block user.' : 'Could not unblock user.',
    );
  };

  const handleBadge = async (user: UserRow) => {
    const title = window.prompt('Assign badge title (leave empty to clear):', user.badgeTitle || '');
    if (title === null) return;
    await runAction(
      () =>
        api.patch(`/admin/users/${user.id}/badge`, {
          badgeTitle: title.trim() || null,
        }),
      'Could not update badge.',
    );
  };

  const handleVerify = async (user: UserRow) => {
    await runAction(
      () => api.patch(`/admin/users/${user.id}/verify`),
      'Could not verify faculty account.',
    );
  };

  const filtered = users.filter((u) => {
    if (filter === 'active' && u.status !== 'active') return false;
    if (filter === 'blocked' && u.status !== 'blocked') return false;
    const q = search.toLowerCase();
    return (
      !q ||
      (u.name || '').toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.department || '').toLowerCase().includes(q)
    );
  });

  if (loading) return <p style={{ color: '#5b21b6' }}>Loading users...</p>;

  return (
    <div
      style={{
        background: '#ffffff',
        border: '1px solid #ddd6fe',
        borderRadius: 16,
        padding: 20,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          {(['all', 'active', 'blocked'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              style={{
                padding: '6px 14px',
                borderRadius: 999,
                border: '1px solid #c4b5fd',
                background: filter === tab ? '#7c3aed' : '#faf9ff',
                color: filter === tab ? '#ffffff' : '#6d28d9',
                fontWeight: 600,
                cursor: 'pointer',
                textTransform: 'capitalize',
              }}
            >
              {tab}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder="Search students..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            padding: '8px 12px',
            borderRadius: 10,
            border: '1px solid #c4b5fd',
            outline: 'none',
            minWidth: 220,
          }}
        />
      </div>

      {error && (
        <div
          style={{
            marginBottom: 14,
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

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '2px solid #ede9fe', color: '#5b21b6' }}>
              <th style={{ padding: 10 }}>Name</th>
              <th style={{ padding: 10 }}>Department</th>
              <th style={{ padding: 10 }}>Role</th>
              <th style={{ padding: 10 }}>Status</th>
              <th style={{ padding: 10 }}>Warnings</th>
              <th style={{ padding: 10 }}>Badge</th>
              <th style={{ padding: 10 }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} style={{ padding: 20, textAlign: 'center', color: '#6d28d9' }}>
                  No users match this view.
                </td>
              </tr>
            )}
            {filtered.map((u) => {
              const status = u.status === 'blocked' ? 'blocked' : 'active';
              return (
                <tr key={u.id} style={{ borderBottom: '1px solid #ede9fe' }}>
                  <td style={{ padding: 10 }}>
                    <div style={{ fontWeight: 600, color: '#4c1d95' }}>
                      {u.name || 'Unnamed'}
                      {u.ghostMode && (
                        <span
                          title="This user has Ghost Mode on (voluntary privacy setting)"
                          style={{
                            marginLeft: 6,
                            fontSize: 11,
                            padding: '2px 7px',
                            borderRadius: 999,
                            background: '#ede9fe',
                            color: '#5b21b6',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <Ghost size={13} className="ico-inline" /> Ghost Mode
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: '#6d28d9', opacity: 0.75 }}>{u.email}</div>
                  </td>
                  <td style={{ padding: 10 }}>{u.department || '—'}</td>
                  <td style={{ padding: 10, textTransform: 'capitalize' }}>
                    {u.role}
                    {u.role === 'faculty' && (
                      <span
                        title={u.isVerified ? 'Verified faculty' : 'Waiting for verification'}
                        style={{
                          marginLeft: 6,
                          fontSize: 11,
                          padding: '2px 7px',
                          borderRadius: 999,
                          background: u.isVerified ? '#dcfce7' : '#fef3c7',
                          color: u.isVerified ? '#166534' : '#92400e',
                        }}
                      >
                        {u.isVerified ? 'Verified' : 'Pending'}
                      </span>
                    )}
                  </td>
                  <td style={{ padding: 10 }}>
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 600,
                        textTransform: 'capitalize',
                        background: status === 'blocked' ? '#ffe4e6' : '#dcfce7',
                        color: status === 'blocked' ? '#be123c' : '#166534',
                      }}
                    >
                      {status}
                    </span>
                  </td>
                  <td style={{ padding: 10 }}>{u.warningCount || 0}</td>
                  <td style={{ padding: 10 }}>{u.badgeTitle || '—'}</td>
                  <td style={{ padding: 10 }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {u.role === 'faculty' && !u.isVerified && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleVerify(u)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 8,
                            border: 'none',
                            background: '#16a34a',
                            color: '#ffffff',
                            cursor: 'pointer',
                            fontSize: 12,
                            fontWeight: 600,
                          }}
                        >
                          Verify
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleWarn(u.id)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: 8,
                          border: '1px solid #c4b5fd',
                          background: '#faf9ff',
                          color: '#6d28d9',
                          cursor: 'pointer',
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        Warn
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleToggleBlock(u)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: 8,
                          border: 'none',
                          background: status === 'blocked' ? '#16a34a' : '#7c3aed',
                          color: '#ffffff',
                          cursor: 'pointer',
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        {status === 'blocked' ? 'Unblock' : 'Block'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleBadge(u)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: 8,
                          border: '1px solid #ddd6fe',
                          background: '#f5f3ff',
                          color: '#5b21b6',
                          cursor: 'pointer',
                          fontSize: 12,
                        }}
                      >
                        Badge
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
