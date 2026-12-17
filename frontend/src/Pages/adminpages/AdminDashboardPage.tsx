import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';

interface DashboardStats {
  totalUsers: number;
  totalReports: number;
  openReports: number;
  resolutionRate: number;
  highRiskCount: number;
  blockedCount: number;
  mvp?: { id: string; name: string | null; email: string; score: number } | null;
}

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/admin/dashboard')
      .then(({ data }) => setStats(data.stats || null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p style={{ color: '#9d174d' }}>Loading summary...</p>;
  if (!stats) return <p style={{ color: '#be185d' }}>Could not load summary.</p>;

  const cards = [
    { label: 'Total Users', value: stats.totalUsers, sub: 'Registered students & admins' },
    { label: 'Open Reports', value: stats.openReports, sub: `${stats.totalReports} total reports` },
    { label: 'Resolution Rate', value: `${stats.resolutionRate}%`, sub: 'Resolved vs total' },
    { label: 'High Risk Accounts', value: stats.highRiskCount, sub: '2+ active warnings' },
    { label: 'Blocked Users', value: stats.blockedCount, sub: 'Currently suspended' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 16,
        }}
      >
        {cards.map((c) => (
          <div
            key={c.label}
            style={{
              background: '#ffffff',
              border: '1px solid #fbcfe8',
              borderRadius: 16,
              padding: 20,
              boxShadow: '0 4px 14px rgba(219, 39, 119, 0.05)',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 600, color: '#be185d' }}>{c.label}</div>
            <div style={{ fontSize: 30, fontWeight: 700, color: '#831843', margin: '6px 0' }}>
              {c.value}
            </div>
            <div style={{ fontSize: 12, color: '#9d174d', opacity: 0.75 }}>{c.sub}</div>
          </div>
        ))}
      </div>

      {stats.mvp && (
        <div
          style={{
            background: '#fff5f7',
            border: '1px solid #f9a8d4',
            borderRadius: 16,
            padding: 20,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#db2777', textTransform: 'uppercase' }}>
              Most Active Student (MVP)
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#831843', marginTop: 4 }}>
              {stats.mvp.name || 'Unnamed'} ({stats.mvp.email})
            </div>
          </div>
          <div
            style={{
              padding: '6px 14px',
              borderRadius: 999,
              background: '#fce7f3',
              color: '#be185d',
              fontWeight: 700,
              fontSize: 14,
            }}
          >
            Score: {stats.mvp.score}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <Link
          to="/admin/users"
          style={{
            padding: '10px 18px',
            borderRadius: 10,
            background: '#db2777',
            color: '#ffffff',
            textDecoration: 'none',
            fontWeight: 600,
            fontSize: 14,
          }}
        >
          Go to All Users →
        </Link>
        <Link
          to="/admin/reports"
          style={{
            padding: '10px 18px',
            borderRadius: 10,
            background: '#ffffff',
            border: '1px solid #f9a8d4',
            color: '#be185d',
            textDecoration: 'none',
            fontWeight: 600,
            fontSize: 14,
          }}
        >
          Review Open Reports →
        </Link>
      </div>
    </div>
  );
}