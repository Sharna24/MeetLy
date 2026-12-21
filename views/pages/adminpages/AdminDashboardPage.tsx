import { useCallback, useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../../../controllers/client/services/api';

interface DashboardStats {
  totalUsers: number;
  totalReports: number;
  openReports: number;
  resolutionRate: number;
  highRiskCount: number;
  blockedCount: number;
  mvp?: { id: string; name: string | null; email: string; score: number } | null;
}

interface FacultyRow {
  id: string;
  name: string | null;
  email: string;
  department: string | null;
}

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [unverifiedFaculty, setUnverifiedFaculty] = useState<FacultyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/admin/dashboard');
      setStats(data.stats || null);
      setUnverifiedFaculty(data.unverifiedFaculty || []);
      setError('');
    } catch (e) {
      setError(errorMessage(e, 'Could not load summary.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleVerify = async (id: string) => {
    setVerifyingId(id);
    setError('');
    try {
      await api.patch(`/admin/users/${id}/verify`);
      await load();
    } catch (e) {
      setError(errorMessage(e, 'Could not verify faculty account.'));
    } finally {
      setVerifyingId(null);
    }
  };

  if (loading) return <p style={{ color: '#5b21b6' }}>Loading summary...</p>;
  if (!stats) {
    return <p style={{ color: '#6d28d9' }}>{error || 'Could not load summary.'}</p>;
  }

  const cards = [
    { label: 'Total Users', value: stats.totalUsers, sub: 'Registered accounts' },
    { label: 'Open Reports', value: stats.openReports, sub: `${stats.totalReports} total reports` },
    { label: 'Resolution Rate', value: `${stats.resolutionRate}%`, sub: 'Resolved vs total' },
    { label: 'High Risk Accounts', value: stats.highRiskCount, sub: '2+ warnings, not blocked' },
    { label: 'Blocked Users', value: stats.blockedCount, sub: 'Currently suspended' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {error && (
        <div
          style={{
            padding: '10px 14px',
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
              border: '1px solid #ddd6fe',
              borderRadius: 16,
              padding: 20,
              boxShadow: '0 4px 14px rgba(124, 58, 237, 0.05)',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 600, color: '#6d28d9' }}>{c.label}</div>
            <div style={{ fontSize: 30, fontWeight: 700, color: '#4c1d95', margin: '6px 0' }}>
              {c.value}
            </div>
            <div style={{ fontSize: 12, color: '#5b21b6', opacity: 0.75 }}>{c.sub}</div>
          </div>
        ))}
      </div>

      {stats.mvp && (
        <div
          style={{
            background: '#faf9ff',
            border: '1px solid #c4b5fd',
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
            <div style={{ fontSize: 12, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase' }}>
              Most Active Student (MVP)
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#4c1d95', marginTop: 4 }}>
              {stats.mvp.name || 'Unnamed'} ({stats.mvp.email})
            </div>
          </div>
          <div
            style={{
              padding: '6px 14px',
              borderRadius: 999,
              background: '#ede9fe',
              color: '#6d28d9',
              fontWeight: 700,
              fontSize: 14,
            }}
          >
            Score: {stats.mvp.score}
          </div>
        </div>
      )}

      <div
        style={{
          background: '#ffffff',
          border: '1px solid #ddd6fe',
          borderRadius: 16,
          padding: 20,
        }}
      >
        <h3 style={{ margin: '0 0 12px', color: '#5b21b6' }}>
          Unverified Faculty ({unverifiedFaculty.length})
        </h3>
        {unverifiedFaculty.length === 0 ? (
          <p style={{ margin: 0, color: '#6d28d9', fontSize: 14 }}>
            All faculty accounts are verified.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {unverifiedFaculty.map((f) => (
              <div
                key={f.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: '#faf9ff',
                  border: '1px solid #ede9fe',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, color: '#4c1d95' }}>{f.name || 'Unnamed'}</div>
                  <div style={{ fontSize: 12, color: '#6d28d9' }}>
                    {f.email}
                    {f.department ? ` · ${f.department}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={verifyingId === f.id}
                  onClick={() => handleVerify(f.id)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: '#16a34a',
                    color: '#ffffff',
                    fontWeight: 600,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  {verifyingId === f.id ? 'Verifying...' : 'Verify faculty'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <Link
          to="/admin/users"
          style={{
            padding: '10px 18px',
            borderRadius: 10,
            background: '#7c3aed',
            color: '#ffffff',
            textDecoration: 'none',
            fontWeight: 600,
            fontSize: 14,
          }}
        >
          Go to All Users <ArrowRight size={15} className="ico-inline" />
        </Link>
        <Link
          to="/admin/reports"
          style={{
            padding: '10px 18px',
            borderRadius: 10,
            background: '#ffffff',
            border: '1px solid #c4b5fd',
            color: '#6d28d9',
            textDecoration: 'none',
            fontWeight: 600,
            fontSize: 14,
          }}
        >
          Review Open Reports <ArrowRight size={15} className="ico-inline" />
        </Link>
      </div>
    </div>
  );
}
