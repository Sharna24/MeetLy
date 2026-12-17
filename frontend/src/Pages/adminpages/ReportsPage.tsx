import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../../services/api';

interface ReportRow {
  id: string;
  reporterId: string;
  reportedUserId: string;
  category: string;
  note: string;
  status: string;
  adminNote: string | null;
  createdAt: string;
}

interface UserLite {
  id: string;
  name: string | null;
  email: string;
}

export default function ReportsPage() {
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [usersById, setUsersById] = useState<Record<string, UserLite>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadReports = useCallback(async () => {
    try {
      const { data } = await api.get('/admin/dashboard');
      setReports(data.reports || []);
      const map: Record<string, UserLite> = {};
      for (const u of data.allUsers || []) {
        map[u.id] = { id: u.id, name: u.name, email: u.email };
      }
      setUsersById(map);
    } catch (e) {
      setError(errorMessage(e, 'Could not load reports.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleAction = async (
    reportId: string,
    status: 'dismissed' | 'warned' | 'blocked',
  ) => {
    const input = window.prompt(`Optional admin note for marking as ${status}:`) || '';
    setBusy(true);
    setError('');
    try {
      await api.patch(`/admin/reports/${reportId}`, { status, adminNote: input });
      await loadReports();
    } catch (e) {
      setError(errorMessage(e, 'Could not update report.'));
      await loadReports();
    } finally {
      setBusy(false);
    }
  };

  const userLabel = (id: string) => {
    const u = usersById[id];
    if (!u) return id;
    return u.name ? `${u.name} (${u.email})` : u.email;
  };

  if (loading) return <p style={{ color: '#9d174d' }}>Loading reports...</p>;

  return (
    <div
      style={{
        background: '#ffffff',
        border: '1px solid #fbcfe8',
        borderRadius: 16,
        padding: 20,
      }}
    >
      <h3 style={{ marginTop: 0, color: '#9d174d' }}>All Reports ({reports.length})</h3>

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

      {reports.length === 0 ? (
        <p style={{ color: '#be185d' }}>No reports yet.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '2px solid #fce7f3', color: '#9d174d' }}>
                <th style={{ padding: 10 }}>Reported User</th>
                <th style={{ padding: 10 }}>Reported By</th>
                <th style={{ padding: 10 }}>Category</th>
                <th style={{ padding: 10 }}>Details</th>
                <th style={{ padding: 10 }}>Status</th>
                <th style={{ padding: 10 }}>Admin Note</th>
                <th style={{ padding: 10 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => {
                const isOpen = r.status === 'open' || r.status === 'pending';
                return (
                  <tr key={r.id} style={{ borderBottom: '1px solid #fce7f3' }}>
                    <td style={{ padding: 10 }}>{userLabel(r.reportedUserId)}</td>
                    <td style={{ padding: 10 }}>{userLabel(r.reporterId)}</td>
                    <td style={{ padding: 10, fontWeight: 600, color: '#831843' }}>{r.category}</td>
                    <td style={{ padding: 10 }}>{r.note}</td>
                    <td style={{ padding: 10, textTransform: 'capitalize' }}>
                      <span
                        style={{
                          padding: '3px 10px',
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 600,
                          background: isOpen ? '#fef3c7' : '#fce7f3',
                          color: isOpen ? '#92400e' : '#be185d',
                        }}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td style={{ padding: 10, color: '#6b7280' }}>{r.adminNote || '—'}</td>
                    <td style={{ padding: 10 }}>
                      {isOpen ? (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAction(r.id, 'dismissed')}
                            style={{
                              padding: '5px 10px',
                              borderRadius: 8,
                              border: '1px solid #f9a8d4',
                              background: '#fff5f7',
                              color: '#831843',
                              cursor: 'pointer',
                              fontSize: 12,
                            }}
                          >
                            Dismiss
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAction(r.id, 'warned')}
                            style={{
                              padding: '5px 10px',
                              borderRadius: 8,
                              border: '1px solid #f9a8d4',
                              background: '#fce7f3',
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
                            disabled={busy}
                            onClick={() => handleAction(r.id, 'blocked')}
                            style={{
                              padding: '5px 10px',
                              borderRadius: 8,
                              border: 'none',
                              background: '#db2777',
                              color: '#ffffff',
                              cursor: 'pointer',
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          >
                            Block
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: 12, color: '#9ca3af' }}>Resolved</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
