import { useEffect, useState } from 'react';
import { api } from '../../services/api';

interface UserRow {
  id: string;
  name: string | null;
  email: string;
  department: string | null;
  role: string;
  status: string;
  warningCount: number;
  blockCount: number;
  badgeTitle: string | null;
}

export default function AllUsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [filter, setFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    try {
      const { data } = await api.get('/admin/dashboard');
      setUsers(data.allUsers || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleWarn = async (id: string) => {
    const message = window.prompt('Enter warning message for this user:');
    if (!message) return;
    await api.patch(`/admin/users/${id}/warn`, { message, category: 'Policy Warning' });
    loadData();
  };

  const handleToggleBlock = async (user: UserRow) => {
    const endpoint =
      user.status === 'blocked'
        ? `/admin/users/${user.id}/unblock`
        : `/admin/users/${user.id}/block`;
    await api.patch(endpoint);
    loadData();
  };

  const handleBadge = async (user: UserRow) => {
    const title = window.prompt('Assign badge title (leave empty to clear):', user.badgeTitle || '');
    if (title === null) return;
    await api.patch(`/admin/users/${user.id}/badge`, {
      badgeTitle: title.trim() || null,
    });
    loadData();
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

  if (loading) return <p style={{ color: '#9d174d' }}>Loading users...</p>;

  return (
    <div
      style={{
        background: '#ffffff',
        border: '1px solid #fbcfe8',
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
                border: '1px solid #f9a8d4',
                background: filter === tab ? '#db2777' : '#fff5f7',
                color: filter === tab ? '#ffffff' : '#be185d',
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
            border: '1px solid #f9a8d4',
            outline: 'none',
            minWidth: 220,
          }}
        />
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '2px solid #fce7f3', color: '#9d174d' }}>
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
            {filtered.map((u) => (
              <tr key={u.id} style={{ borderBottom: '1px solid #fce7f3' }}>
                <td style={{ padding: 10 }}>
                  <div style={{ fontWeight: 600, color: '#831843' }}>{u.name || 'Unnamed'}</div>
                  <div style={{ fontSize: 12, color: '#be185d', opacity: 0.75 }}>{u.email}</div>
                </td>
                <td style={{ padding: 10 }}>{u.department || '—'}</td>
                <td style={{ padding: 10, textTransform: 'capitalize' }}>{u.role}</td>
                <td style={{ padding: 10 }}>
                  <span
                    style={{
                      padding: '3px 10px',
                      borderRadius: 999,
                      fontSize: 12,
                      fontWeight: 600,
                      background: u.status === 'blocked' ? '#ffe4e6' : '#dcfce7',
                      color: u.status === 'blocked' ? '#be123c' : '#166534',
                    }}
                  >
                    {u.status}
                  </span>
                </td>
                <td style={{ padding: 10 }}>{u.warningCount || 0}</td>
                <td style={{ padding: 10 }}>{u.badgeTitle || '—'}</td>
                <td style={{ padding: 10 }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => handleWarn(u.id)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: 8,
                        border: '1px solid #f9a8d4',
                        background: '#fff5f7',
                        color: '#be185d',
                        cursor: 'pointer',
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      Warn
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleBlock(u)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: 8,
                        border: 'none',
                        background: u.status === 'blocked' ? '#16a34a' : '#db2777',
                        color: '#ffffff',
                        cursor: 'pointer',
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      {u.status === 'blocked' ? 'Unblock' : 'Block'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBadge(u)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: 8,
                        border: '1px solid #fbcfe8',
                        background: '#fdf2f8',
                        color: '#9d174d',
                        cursor: 'pointer',
                        fontSize: 12,
                      }}
                    >
                      Badge
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}