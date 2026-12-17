import { useEffect, useState } from 'react';
import { api } from '../../services/api';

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

export default function ReportsPage() {
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadReports = async () => {
    try {
      const { data } = await api.get('/admin/dashboard');
      setReports(data.reports || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  const handleAction = async (
    reportId: string,
    status: 'dismissed' | 'warned' | 'blocked',
  ) => {
    const adminNote = window.prompt(`Optional admin note for marking as ${status}:`) || '';
    await api.patch(`/admin/reports/${reportId}`, { status, adminNote });
    loadReports();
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
      {reports.length === 0 ? (
        <p style={{ color: '#be185d' }}>No reports yet.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '2px solid #fce7f3', color: '#9d174d' }}>
                <th style={{ padding: 10 }}>Category</th>
                <th style={{ padding: 10 }}>Details</th>
                <th style={{ padding: 10 }}>Status</th>
                <th style={{ padding: 10 }}>Admin Note</th>
                <th style={{ padding: 10 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.id} style={{ borderBottom: '1px solid #fce7f3' }}>
                  <td style={{ padding: 10, fontWeight: 600, color: '#831843' }}>{r.category}</td>
                  <td style={{ padding: 10 }}>{r.note}</td>
                  <td style={{ padding: 10, textTransform: 'capitalize' }}>
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 600,
                        background: r.status === 'open' ? '#fef3c7' : '#fce7f3',
                        color: r.status === 'open' ? '#92400e' : '#be185d',
                      }}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td style={{ padding: 10, color: '#6b7280' }}>{r.adminNote || '—'}</td>
                  <td style={{ padding: 10 }}>
                    {r.status === 'open' ? (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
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
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}