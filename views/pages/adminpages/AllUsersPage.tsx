import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Award,
  Ban,
  CheckCircle2,
  ChevronDown,
  Ghost,
  Images,
  MessageCircle,
  MessageSquareText,
  MoreHorizontal,
  ShieldCheck,
  TriangleAlert,
  Trophy,
  UserRound,
  X,
} from 'lucide-react';
import { api, errorMessage } from '../../../controllers/client/services/api';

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

interface PersonRef {
  id: string;
  name: string | null;
  email: string;
}

interface UserDetailsResponse {
  user: UserRow & {
    avatarUrl: string | null;
    studentId: string | null;
    bio: string | null;
    suspendedAt: string | null;
    suspendedUntil: string | null;
    suspensionReason: string | null;
    createdAt: string;
    lastLoginAt: string | null;
  };
  activity: {
    postCount: number;
    commentCount: number;
    directChatCount: number;
    groupChatCount: number;
    chatCount: number;
    overallScore: number;
  };
  badges: {
    current: string | null;
    history: {
      id: string;
      title: string;
      category: string;
      status: 'pending' | 'accepted' | 'declined';
      reason: string | null;
      createdAt: string;
      respondedAt: string | null;
      awardedBy: PersonRef | null;
    }[];
  };
  warnings: {
    id: string;
    category: string;
    message: string;
    date: string;
    reportId: string | null;
    admin: PersonRef | null;
    source: 'table' | 'legacy';
  }[];
  blockHistory: {
    id: string;
    type: 'blocked' | 'unblocked' | 'appeal';
    label: string;
    reason: string | null;
    date: string;
    by: PersonRef | null;
    status?: string;
  }[];
}

const WARNING_CATEGORIES = [
  'Policy Warning',
  'Harassment',
  'Spam',
  'Hate speech',
  'Inappropriate content',
  'Other',
];

const BADGE_STATUS_STYLE: Record<string, React.CSSProperties> = {
  pending: { background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' },
  accepted: { background: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0' },
  declined: { background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca' },
};

const modalOverlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(46, 16, 101, 0.45)',
  display: 'grid',
  placeItems: 'center',
  padding: 16,
  zIndex: 80,
};

const modalCard: React.CSSProperties = {
  width: 'min(720px, 100%)',
  maxHeight: '90vh',
  overflowY: 'auto',
  background: '#ffffff',
  borderRadius: 18,
  border: '1px solid #ddd6fe',
  padding: 22,
  boxSizing: 'border-box',
  boxShadow: '0 24px 60px rgba(46, 16, 101, 0.25)',
};

const sectionCard: React.CSSProperties = {
  border: '1px solid #ede9fe',
  borderRadius: 12,
  padding: 14,
  background: '#faf9ff',
};

function formatDate(iso: string | null | undefined) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export default function AllUsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [filter, setFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // Action dropdown menu anchored with viewport coordinates so table overflow never clips it.
  const [menuState, setMenuState] = useState<{
    user: UserRow;
    top: number;
    left: number;
  } | null>(null);

  // Clicked-user detail modal state.
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [details, setDetails] = useState<UserDetailsResponse | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');

  // Action dialog for Warning or Block.
  const [actionModal, setActionModal] = useState<{
    kind: 'warn' | 'block';
    user: UserRow;
  } | null>(null);
  const [warnCategory, setWarnCategory] = useState('Policy Warning');
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');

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

  const loadUserDetails = useCallback(async (userId: string) => {
    setDetailsLoading(true);
    setDetailsError('');
    try {
      const { data } = await api.get<UserDetailsResponse>(`/admin/users/${userId}/details`);
      setDetails(data);
    } catch (e) {
      setDetailsError(errorMessage(e, 'Could not load user details.'));
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Close dropdown menu on outside click, scroll, resize, or Escape.
  useEffect(() => {
    if (!menuState) return;
    const close = () => setMenuState(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuState]);

  // Escape closes top-most modal.
  useEffect(() => {
    if (!selectedUserId && !actionModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return;
      if (actionModal) {
        setActionModal(null);
      } else {
        setSelectedUserId(null);
        setDetails(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedUserId, actionModal, busy]);

  function openUserDetails(user: UserRow) {
    setMenuState(null);
    setSelectedUserId(user.id);
    setDetails(null);
    void loadUserDetails(user.id);
  }

  function closeUserDetails() {
    setSelectedUserId(null);
    setDetails(null);
    setDetailsError('');
  }

  function toggleActionMenu(e: React.MouseEvent<HTMLButtonElement>, user: UserRow) {
    e.stopPropagation();
    if (menuState?.user.id === user.id) {
      setMenuState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 176;
    const estimatedHeight = 110;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow < estimatedHeight ? Math.max(8, rect.top - estimatedHeight - 4) : rect.bottom + 4;
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
    setMenuState({ user, top, left });
  }

  const refreshAfterMutation = async (targetUserId: string) => {
    await loadData();
    if (selectedUserId === targetUserId) {
      await loadUserDetails(targetUserId);
    }
  };

  const runAction = async (
    targetUserId: string,
    action: () => Promise<unknown>,
    fallback: string,
    successText: string,
  ) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(successText);
      await refreshAfterMutation(targetUserId);
      return true;
    } catch (e) {
      setError(errorMessage(e, fallback));
      return false;
    } finally {
      setBusy(false);
    }
  };

  function openWarnModal(user: UserRow) {
    setMenuState(null);
    setWarnCategory('Policy Warning');
    setActionMessage('');
    setActionError('');
    setActionModal({ kind: 'warn', user });
  }

  function openBlockModal(user: UserRow) {
    setMenuState(null);
    setActionMessage('');
    setActionError('');
    setActionModal({ kind: 'block', user });
  }

  async function handleUnblock(user: UserRow) {
    setMenuState(null);
    await runAction(
      user.id,
      () => api.patch(`/admin/users/${user.id}/unblock`),
      'Could not unblock user.',
      `${user.name || user.email} has been unblocked.`,
    );
  }

  async function handleVerify(user: UserRow) {
    await runAction(
      user.id,
      () => api.patch(`/admin/users/${user.id}/verify`),
      'Could not verify faculty account.',
      `${user.name || user.email} has been verified.`,
    );
  }

  async function submitActionModal(e: FormEvent) {
    e.preventDefault();
    if (!actionModal || busy) return;
    const { kind, user } = actionModal;
    const trimmed = actionMessage.trim();

    if (kind === 'warn' && !trimmed) {
      setActionError('Please enter a warning message for this user.');
      return;
    }

    setBusy(true);
    setActionError('');
    setError('');
    setNotice('');
    try {
      if (kind === 'warn') {
        await api.patch(`/admin/users/${user.id}/warn`, {
          message: trimmed,
          category: warnCategory,
        });
        setNotice(`Warning sent to ${user.name || user.email}.`);
      } else {
        await api.patch(`/admin/users/${user.id}/block`, trimmed ? { reason: trimmed } : {});
        setNotice(`${user.name || user.email} has been blocked.`);
      }
      setActionModal(null);
      await refreshAfterMutation(user.id);
    } catch (err) {
      setActionError(errorMessage(err, kind === 'warn' ? 'Could not warn user.' : 'Could not block user.'));
    } finally {
      setBusy(false);
    }
  }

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
          marginBottom: 12,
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

      <p style={{ margin: '0 0 14px', fontSize: 12, color: '#6d28d9', opacity: 0.85 }}>
        Click any user row to view their post, comment, and chat counts, badges, and full warning and block history.
      </p>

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

      {notice && (
        <div
          style={{
            marginBottom: 14,
            padding: '10px 12px',
            borderRadius: 10,
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            color: '#166534',
            fontSize: 13,
          }}
        >
          {notice}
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
              <th style={{ padding: 10 }}>Action</th>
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
              const isMenuOpen = menuState?.user.id === u.id;
              return (
                <tr
                  key={u.id}
                  onClick={() => openUserDetails(u)}
                  style={{
                    borderBottom: '1px solid #ede9fe',
                    cursor: 'pointer',
                    transition: 'background 0.12s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = '#faf9ff';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <td style={{ padding: 10 }}>
                    <div style={{ fontWeight: 600, color: '#4c1d95', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                      <span>{u.name || 'Unnamed'}</span>
                      {u.ghostMode && (
                        <span
                          title="This user has Ghost Mode on (voluntary privacy setting)"
                          style={{
                            fontSize: 11,
                            padding: '2px 7px',
                            borderRadius: 999,
                            background: '#ede9fe',
                            color: '#5b21b6',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Ghost size={12} /> Ghost Mode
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
                  <td style={{ padding: 10 }}>
                    {u.badgeTitle ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: '#fef3c7',
                          color: '#92400e',
                          border: '1px solid #fde68a',
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        <Award size={12} /> {u.badgeTitle}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td style={{ padding: 10 }} onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      {u.role === 'faculty' && !u.isVerified && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleVerify(u)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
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
                          <CheckCircle2 size={13} /> Verify
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                        onClick={(e) => toggleActionMenu(e, u)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '6px 11px',
                          borderRadius: 8,
                          border: isMenuOpen ? '1px solid #7c3aed' : '1px solid #c4b5fd',
                          background: isMenuOpen ? '#ede9fe' : '#faf9ff',
                          color: '#5b21b6',
                          cursor: 'pointer',
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        <MoreHorizontal size={14} /> Action <ChevronDown size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Floating Action dropdown menu */}
      {menuState && (
        <div
          role="menu"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: menuState.top,
            left: menuState.left,
            width: 176,
            background: '#ffffff',
            border: '1px solid #ddd6fe',
            borderRadius: 12,
            boxShadow: '0 14px 36px rgba(46, 16, 101, 0.18)',
            padding: 6,
            zIndex: 70,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={() => openWarnModal(menuState.user)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              width: '100%',
              padding: '8px 10px',
              borderRadius: 8,
              border: 'none',
              background: '#fffbeb',
              color: '#92400e',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <TriangleAlert size={15} /> Warning
          </button>

          {menuState.user.status === 'blocked' ? (
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => void handleUnblock(menuState.user)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                width: '100%',
                padding: '8px 10px',
                borderRadius: 8,
                border: 'none',
                background: '#f0fdf4',
                color: '#166534',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <ShieldCheck size={15} /> Unblock
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => openBlockModal(menuState.user)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                width: '100%',
                padding: '8px 10px',
                borderRadius: 8,
                border: 'none',
                background: '#fef2f2',
                color: '#b91c1c',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <Ban size={15} /> Block
            </button>
          )}
        </div>
      )}

      {/* User Details Modal */}
      {selectedUserId && (
        <div
          style={modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeUserDetails();
          }}
        >
          <div style={modalCard} role="dialog" aria-modal="true" aria-labelledby="user-detail-title">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                {details?.user.avatarUrl ? (
                  <img
                    src={details.user.avatarUrl}
                    alt=""
                    style={{ width: 52, height: 52, borderRadius: 999, objectFit: 'cover', flexShrink: 0 }}
                  />
                ) : (
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 999,
                      background: '#ede9fe',
                      color: '#5b21b6',
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <UserRound size={24} />
                  </div>
                )}
                <div style={{ minWidth: 0 }}>
                  <h3
                    id="user-detail-title"
                    style={{ margin: 0, color: '#4c1d95', fontSize: 18, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
                  >
                    <span>{details?.user.name || 'User details'}</span>
                    {details?.user.badgeTitle && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '2px 9px',
                          borderRadius: 999,
                          background: '#fef3c7',
                          color: '#92400e',
                          border: '1px solid #fde68a',
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        <Award size={12} /> {details.user.badgeTitle}
                      </span>
                    )}
                  </h3>
                  {details && (
                    <div style={{ fontSize: 13, color: '#6d28d9' }}>{details.user.email}</div>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={closeUserDetails}
                style={{
                  border: 'none',
                  background: '#ede9fe',
                  color: '#5b21b6',
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  cursor: 'pointer',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            </div>

            {detailsLoading && <p style={{ color: '#6d28d9', fontSize: 14 }}>Loading user details...</p>}
            {detailsError && (
              <div style={{ padding: '10px 12px', borderRadius: 10, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 13 }}>
                {detailsError}
              </div>
            )}

            {details && !detailsLoading && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Profile metadata chips */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
                  <span style={{ padding: '3px 10px', borderRadius: 999, background: '#ede9fe', color: '#5b21b6', fontWeight: 600, textTransform: 'capitalize' }}>
                    {details.user.role}
                  </span>
                  <span
                    style={{
                      padding: '3px 10px',
                      borderRadius: 999,
                      fontWeight: 600,
                      textTransform: 'capitalize',
                      background: details.user.status === 'blocked' ? '#ffe4e6' : '#dcfce7',
                      color: details.user.status === 'blocked' ? '#be123c' : '#166534',
                    }}
                  >
                    {details.user.status === 'blocked' ? 'Blocked' : 'Active'}
                  </span>
                  {details.user.ghostMode && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 999, background: '#ede9fe', color: '#5b21b6', fontWeight: 600 }}>
                      <Ghost size={12} /> Ghost Mode
                    </span>
                  )}
                  {details.user.department && (
                    <span style={{ padding: '3px 10px', borderRadius: 999, background: '#f3f4f6', color: '#374151', fontWeight: 500 }}>
                      Dept: {details.user.department}
                    </span>
                  )}
                  {details.user.studentId && (
                    <span style={{ padding: '3px 10px', borderRadius: 999, background: '#f3f4f6', color: '#374151', fontWeight: 500 }}>
                      {details.user.role === 'faculty' ? 'Initial' : 'ID'}: {details.user.studentId}
                    </span>
                  )}
                </div>

                {details.user.bio && (
                  <p style={{ margin: 0, fontSize: 13, color: '#374151' }}>{details.user.bio}</p>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12, color: '#6b7280' }}>
                  <span>Joined: {formatDate(details.user.createdAt)}</span>
                  <span>Last login: {formatDate(details.user.lastLoginAt)}</span>
                </div>

                {/* Live Activity Counts */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                    gap: 10,
                  }}
                >
                  <div style={sectionCard}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#6d28d9', fontWeight: 600 }}>
                      <Images size={14} /> Posts
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: '#4c1d95', marginTop: 4 }}>
                      {details.activity.postCount}
                    </div>
                  </div>
                  <div style={sectionCard}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#6d28d9', fontWeight: 600 }}>
                      <MessageSquareText size={14} /> Comments
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: '#4c1d95', marginTop: 4 }}>
                      {details.activity.commentCount}
                    </div>
                  </div>
                  <div style={sectionCard}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#6d28d9', fontWeight: 600 }}>
                      <MessageCircle size={14} /> Chats
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: '#4c1d95', marginTop: 4 }}>
                      {details.activity.chatCount}
                    </div>
                    <div style={{ fontSize: 11, color: '#6b7280' }}>
                      {details.activity.directChatCount} DM · {details.activity.groupChatCount} Group
                    </div>
                  </div>
                  <div style={sectionCard}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#6d28d9', fontWeight: 600 }}>
                      <Trophy size={14} /> Contribution
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: '#4c1d95', marginTop: 4 }}>
                      {details.activity.overallScore}
                    </div>
                    <div style={{ fontSize: 11, color: '#6b7280' }}>pts</div>
                  </div>
                </div>

                {/* Badges */}
                <div style={sectionCard}>
                  <h4 style={{ margin: '0 0 8px', color: '#4c1d95', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Award size={15} /> Badges
                  </h4>
                  <div style={{ fontSize: 13, marginBottom: details.badges.history.length > 0 ? 10 : 0 }}>
                    <strong>Current badge:</strong>{' '}
                    {details.badges.current ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '2px 9px',
                          borderRadius: 999,
                          background: '#fef3c7',
                          color: '#92400e',
                          border: '1px solid #fde68a',
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        <Award size={12} /> {details.badges.current}
                      </span>
                    ) : (
                      <span style={{ color: '#6b7280' }}>None</span>
                    )}
                  </div>
                  {details.badges.history.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {details.badges.history.map((br) => (
                        <div
                          key={br.id}
                          style={{
                            padding: '8px 10px',
                            borderRadius: 10,
                            background: '#ffffff',
                            border: '1px solid #ede9fe',
                            fontSize: 13,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, color: '#4c1d95' }}>
                              <Award size={13} /> {br.title}
                              <span style={{ fontSize: 11, fontWeight: 500, color: '#6b7280', textTransform: 'capitalize' }}>
                                ({br.category})
                              </span>
                            </span>
                            <span
                              style={{
                                padding: '2px 8px',
                                borderRadius: 999,
                                fontSize: 11,
                                fontWeight: 700,
                                textTransform: 'capitalize',
                                ...BADGE_STATUS_STYLE[br.status],
                              }}
                            >
                              {br.status}
                            </span>
                          </div>
                          {br.reason && <div style={{ marginTop: 4, color: '#374151', fontSize: 12 }}>{br.reason}</div>}
                          <div style={{ marginTop: 3, fontSize: 11, color: '#6b7280' }}>
                            Offered by {br.awardedBy?.name || br.awardedBy?.email || 'Admin'} · {formatDate(br.createdAt)}
                            {br.respondedAt ? ` · Responded ${formatDate(br.respondedAt)}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Warning History */}
                <div style={sectionCard}>
                  <h4 style={{ margin: '0 0 8px', color: '#92400e', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <TriangleAlert size={15} /> Warning History ({details.user.warningCount})
                  </h4>
                  {details.warnings.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: '#6b7280' }}>No warnings recorded for this user.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {details.warnings.map((w) => (
                        <div
                          key={w.id}
                          style={{
                            padding: '9px 11px',
                            borderRadius: 10,
                            background: '#ffffff',
                            border: '1px solid #fde68a',
                            fontSize: 13,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ padding: '2px 8px', borderRadius: 999, background: '#fef3c7', color: '#92400e', fontSize: 11, fontWeight: 700 }}>
                              {w.category}
                            </span>
                            <span style={{ fontSize: 11, color: '#6b7280' }}>{formatDate(w.date)}</span>
                          </div>
                          <div style={{ marginTop: 5, color: '#1f2937' }}>{w.message}</div>
                          <div style={{ marginTop: 3, fontSize: 11, color: '#6b7280' }}>
                            {w.admin ? `By ${w.admin.name || w.admin.email}` : w.source === 'legacy' ? 'Legacy record' : 'By admin'}
                            {w.reportId ? ' · From report review' : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Block History */}
                <div style={sectionCard}>
                  <h4 style={{ margin: '0 0 8px', color: '#991b1b', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Ban size={15} /> Block & Appeal History ({details.user.blockCount} {details.user.blockCount === 1 ? 'block' : 'blocks'})
                  </h4>
                  {details.blockHistory.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: '#6b7280' }}>No block or appeal history recorded for this user.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {details.blockHistory.map((item) => {
                        const isBlock = item.type === 'blocked';
                        const isUnblock = item.type === 'unblocked';
                        return (
                          <div
                            key={item.id}
                            style={{
                              padding: '9px 11px',
                              borderRadius: 10,
                              background: '#ffffff',
                              border: `1px solid ${isBlock ? '#fecaca' : isUnblock ? '#bbf7d0' : '#ddd6fe'}`,
                              fontSize: 13,
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  fontWeight: 700,
                                  fontSize: 12,
                                  color: isBlock ? '#b91c1c' : isUnblock ? '#166534' : '#5b21b6',
                                }}
                              >
                                {isBlock ? <Ban size={13} /> : isUnblock ? <ShieldCheck size={13} /> : <MessageSquareText size={13} />}
                                {item.label}
                              </span>
                              <span style={{ fontSize: 11, color: '#6b7280' }}>{formatDate(item.date)}</span>
                            </div>
                            {item.reason && <div style={{ marginTop: 4, color: '#1f2937' }}>{item.reason}</div>}
                            {item.by && (
                              <div style={{ marginTop: 3, fontSize: 11, color: '#6b7280' }}>
                                By {item.by.name || item.by.email}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Quick moderation actions right inside the user modal */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openWarnModal(details.user)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '8px 14px',
                      borderRadius: 10,
                      border: '1px solid #fcd34d',
                      background: '#fffbeb',
                      color: '#92400e',
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: 'pointer',
                    }}
                  >
                    <TriangleAlert size={14} /> Warning
                  </button>
                  {details.user.status === 'blocked' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUnblock(details.user)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '8px 14px',
                        borderRadius: 10,
                        border: 'none',
                        background: '#16a34a',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      <ShieldCheck size={14} /> Unblock
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openBlockModal(details.user)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '8px 14px',
                        borderRadius: 10,
                        border: 'none',
                        background: '#dc2626',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      <Ban size={14} /> Block
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Warning / Block Modal */}
      {actionModal && (
        <div
          style={{ ...modalOverlay, zIndex: 90 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setActionModal(null);
          }}
        >
          <div style={{ ...modalCard, width: 'min(460px, 100%)' }} role="dialog" aria-modal="true" aria-labelledby="moderation-action-title">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <h3
                id="moderation-action-title"
                style={{
                  margin: 0,
                  color: actionModal.kind === 'warn' ? '#92400e' : '#b91c1c',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 17,
                }}
              >
                {actionModal.kind === 'warn' ? <TriangleAlert size={19} /> : <Ban size={19} />}
                {actionModal.kind === 'warn' ? 'Send Warning' : 'Block User'}
              </h3>
              <button
                type="button"
                aria-label="Close"
                disabled={busy}
                onClick={() => setActionModal(null)}
                style={{
                  border: 'none',
                  background: '#ede9fe',
                  color: '#5b21b6',
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  cursor: 'pointer',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <X size={15} />
              </button>
            </div>

            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#4b5563' }}>
              {actionModal.kind === 'warn'
                ? `Issue a formal warning to ${actionModal.user.name || actionModal.user.email}. They will be notified and it will be logged in their history.`
                : `Block ${actionModal.user.name || actionModal.user.email}. They will lose access until unblocked and this reason will be saved in block history.`}
            </p>

            <form onSubmit={submitActionModal} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {actionModal.kind === 'warn' && (
                <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 600, color: '#4c1d95' }}>
                  Category
                  <select
                    value={warnCategory}
                    onChange={(e) => setWarnCategory(e.target.value)}
                    style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid #c4b5fd', fontSize: 14 }}
                  >
                    {WARNING_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 600, color: '#4c1d95' }}>
                {actionModal.kind === 'warn' ? 'Warning message' : 'Reason for blocking (optional)'}
                <textarea
                  value={actionMessage}
                  onChange={(e) => {
                    setActionMessage(e.target.value);
                    if (actionError) setActionError('');
                  }}
                  rows={3}
                  maxLength={500}
                  required={actionModal.kind === 'warn'}
                  placeholder={
                    actionModal.kind === 'warn'
                      ? 'Describe the policy violation clearly...'
                      : 'Shown to admins during block review...'
                  }
                  style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid #c4b5fd', fontSize: 14, resize: 'vertical' }}
                />
              </label>

              {actionError && <p style={{ margin: 0, fontSize: 13, color: '#b91c1c' }}>{actionError}</p>}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setActionModal(null)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 10,
                    border: '1px solid #c4b5fd',
                    background: '#ffffff',
                    color: '#5b21b6',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 16px',
                    borderRadius: 10,
                    border: 'none',
                    background: actionModal.kind === 'warn' ? '#d97706' : '#dc2626',
                    color: '#ffffff',
                    fontWeight: 700,
                    cursor: busy ? 'wait' : 'pointer',
                  }}
                >
                  {actionModal.kind === 'warn' ? <TriangleAlert size={14} /> : <Ban size={14} />}
                  {busy
                    ? 'Saving...'
                    : actionModal.kind === 'warn'
                      ? 'Send Warning'
                      : 'Confirm Block'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
