import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Award, Images, MessageCircle, MessageSquareText, Trophy, UserRound, X } from 'lucide-react';
import { errorMessage } from '../../../controllers/client/services/api';
import { getMostActiveUsers, sendBadgeRequest } from '../../../controllers/client/services/badgesApi';
import {
  ActiveUserRank,
  BadgeCategory,
  BadgeRequestStatus,
  MostActiveOverview,
} from '../../../models/types/badges';

type LeaderboardKey = 'overall' | 'comment' | 'chat' | 'post';

const CATEGORY_META: Record<
  LeaderboardKey,
  { label: string; shortLabel: string; suggestedBadge: string; unit: string; icon: typeof Trophy }
> = {
  overall: {
    label: 'Overall Activity',
    shortLabel: 'Overall',
    suggestedBadge: 'Top Contributor',
    unit: 'pts',
    icon: Trophy,
  },
  comment: {
    label: 'Most Active Commenter',
    shortLabel: 'Comments',
    suggestedBadge: 'Top Commenter',
    unit: 'comments',
    icon: MessageSquareText,
  },
  chat: {
    label: 'Most Active in Chat',
    shortLabel: 'Chat',
    suggestedBadge: 'Top Chatter',
    unit: 'messages',
    icon: MessageCircle,
  },
  post: {
    label: 'Most Active Poster',
    shortLabel: 'Posts',
    suggestedBadge: 'Top Poster',
    unit: 'posts',
    icon: Images,
  },
};

const PRESET_BADGES = [
  'Top Commenter',
  'Top Contributor',
  'Top Chatter',
  'Top Poster',
  'Community Star',
];

const STATUS_STYLE: Record<BadgeRequestStatus, React.CSSProperties> = {
  pending: { background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' },
  accepted: { background: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0' },
  declined: { background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca' },
};

const modalOverlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(74, 4, 78, 0.45)',
  display: 'grid',
  placeItems: 'center',
  padding: 16,
  zIndex: 85,
};

const modalCard: React.CSSProperties = {
  width: 'min(520px, 100%)',
  maxHeight: '90vh',
  overflowY: 'auto',
  background: '#ffffff',
  borderRadius: 18,
  border: '1px solid #fbcfe8',
  padding: 22,
  boxSizing: 'border-box',
  boxShadow: '0 24px 60px rgba(74, 4, 78, 0.25)',
};

function metricOf(user: ActiveUserRank, key: LeaderboardKey): number {
  if (key === 'comment') return user.commentCount;
  if (key === 'chat') return user.chatCount;
  if (key === 'post') return user.postCount;
  return user.overallScore;
}

function formatDate(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export default function AdminBadgesPage() {
  const [data, setData] = useState<MostActiveOverview | null>(null);
  const [activeTab, setActiveTab] = useState<LeaderboardKey>('overall');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Popup state for awarding a badge request to a user.
  const [target, setTarget] = useState<{ user: ActiveUserRank; category: BadgeCategory } | null>(null);
  const [badgeTitle, setBadgeTitle] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getMostActiveUsers());
      setError('');
    } catch (e) {
      setError(errorMessage(e, 'Could not load activity stats.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) setTarget(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, sending]);

  function openAwardModal(user: ActiveUserRank, category: LeaderboardKey) {
    setTarget({ user, category });
    setBadgeTitle(CATEGORY_META[category].suggestedBadge);
    setReason('');
    setFormError('');
    setSuccess('');
  }

  async function submitAward(e: FormEvent) {
    e.preventDefault();
    if (!target || sending) return;
    const title = badgeTitle.trim();
    if (!title) {
      setFormError('Please enter or select a badge title.');
      return;
    }
    setSending(true);
    setFormError('');
    try {
      await sendBadgeRequest({
        userId: target.user.id,
        title,
        category: target.category,
        reason: reason.trim() || undefined,
      });
      const displayName = target.user.name || target.user.email;
      setSuccess(`Badge request "${title}" sent to ${displayName}. It will appear on their profile once they accept it.`);
      setTarget(null);
      await load();
    } catch (err) {
      setFormError(errorMessage(err, 'Could not send badge request.'));
    } finally {
      setSending(false);
    }
  }

  if (loading) return <p style={{ color: '#9d174d' }}>Loading top active users...</p>;

  const rows = data?.rankings[activeTab] ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #fbcfe8',
          borderRadius: 16,
          padding: 18,
        }}
      >
        <h3 style={{ margin: 0, color: '#9d174d', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Award size={20} /> Most Active Users & Badges
        </h3>
        <p style={{ margin: '4px 0 0', color: '#be185d', fontSize: 13 }}>
          See the top contributors across comments, chat, and posts. Offer a customizable badge — once the user accepts it on their Profile, it displays beside their name.
        </p>
      </div>

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 13 }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', fontSize: 13 }}>
          {success}
        </div>
      )}

      {/* Category Leader Cards — asks admin if they want to give a badge to each #1 user */}
      {data && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 14,
          }}
        >
          {(['overall', 'comment', 'chat', 'post'] as LeaderboardKey[]).map((key) => {
            const meta = CATEGORY_META[key];
            const IconComp = meta.icon;
            const leader = data.leaders[key];
            return (
              <div
                key={key}
                style={{
                  background: '#ffffff',
                  border: '1px solid #fbcfe8',
                  borderRadius: 16,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  boxShadow: '0 4px 14px rgba(219, 39, 119, 0.05)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#be185d', textTransform: 'uppercase' }}>
                    <IconComp size={15} /> {meta.label}
                  </span>
                </div>

                {leader ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      {leader.avatarUrl ? (
                        <img src={leader.avatarUrl} alt="" style={{ width: 40, height: 40, borderRadius: 999, objectFit: 'cover', flexShrink: 0 }} />
                      ) : (
                        <div style={{ width: 40, height: 40, borderRadius: 999, background: '#fce7f3', color: '#be185d', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                          <UserRound size={20} />
                        </div>
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, color: '#831843', fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {leader.name || 'Unnamed'}
                        </div>
                        <div style={{ fontSize: 12, color: '#9d174d', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {metricOf(leader, key)} {meta.unit}
                          {leader.department ? ` · ${leader.department}` : ''}
                        </div>
                      </div>
                    </div>

                    <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid #fce7f3', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <span style={{ fontSize: 12, color: '#6b2153' }}>
                        Give a badge to <strong>{leader.name || leader.email}</strong>?
                      </span>
                      <button
                        type="button"
                        onClick={() => openAwardModal(leader, key)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          padding: '8px 12px',
                          borderRadius: 10,
                          border: 'none',
                          background: '#db2777',
                          color: '#ffffff',
                          fontWeight: 700,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        <Award size={15} /> Yes, give badge
                      </button>
                    </div>
                  </>
                ) : (
                  <p style={{ margin: 0, fontSize: 13, color: '#9d174d', opacity: 0.75 }}>
                    No activity recorded yet.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Top 5 Leaderboard by Category */}
      <div style={{ background: '#ffffff', border: '1px solid #fbcfe8', borderRadius: 16, padding: 18 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <h4 style={{ margin: 0, color: '#9d174d' }}>Leaderboard (Top 5)</h4>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['overall', 'comment', 'chat', 'post'] as LeaderboardKey[]).map((key) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 999,
                    border: '1px solid #f9a8d4',
                    background: active ? '#db2777' : '#fff5f7',
                    color: active ? '#ffffff' : '#be185d',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {CATEGORY_META[key].shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {rows.length === 0 ? (
          <p style={{ margin: 0, color: '#be185d', fontSize: 13 }}>No users have activity in this category yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '2px solid #fce7f3', color: '#9d174d' }}>
                  <th style={{ padding: 10 }}>#</th>
                  <th style={{ padding: 10 }}>User</th>
                  <th style={{ padding: 10 }}>Comments</th>
                  <th style={{ padding: 10 }}>Chat</th>
                  <th style={{ padding: 10 }}>Posts</th>
                  <th style={{ padding: 10 }}>Score</th>
                  <th style={{ padding: 10 }}>Current Badge</th>
                  <th style={{ padding: 10 }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u, idx) => (
                  <tr key={u.id} style={{ borderBottom: '1px solid #fce7f3' }}>
                    <td style={{ padding: 10, fontWeight: 700, color: '#be185d' }}>{idx + 1}</td>
                    <td style={{ padding: 10 }}>
                      <div style={{ fontWeight: 600, color: '#831843' }}>{u.name || 'Unnamed'}</div>
                      <div style={{ fontSize: 12, color: '#be185d', opacity: 0.75 }}>{u.email}</div>
                    </td>
                    <td style={{ padding: 10 }}>{u.commentCount}</td>
                    <td style={{ padding: 10 }}>{u.chatCount}</td>
                    <td style={{ padding: 10 }}>{u.postCount}</td>
                    <td style={{ padding: 10, fontWeight: 700, color: '#831843' }}>{u.overallScore}</td>
                    <td style={{ padding: 10 }}>
                      {u.badgeTitle ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 999, background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a', fontSize: 12, fontWeight: 600 }}>
                          <Award size={12} /> {u.badgeTitle}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td style={{ padding: 10 }}>
                      <button
                        type="button"
                        onClick={() => openAwardModal(u, activeTab)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: '1px solid #f9a8d4',
                          background: '#fff5f7',
                          color: '#be185d',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Award size={13} /> Give badge
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Badge Requests */}
      {data && (
        <div style={{ background: '#ffffff', border: '1px solid #fbcfe8', borderRadius: 16, padding: 18 }}>
          <h4 style={{ margin: '0 0 12px', color: '#9d174d' }}>Recent Badge Requests</h4>
          {data.recentRequests.length === 0 ? (
            <p style={{ margin: 0, color: '#be185d', fontSize: 13 }}>No badge requests have been sent yet.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '2px solid #fce7f3', color: '#9d174d' }}>
                    <th style={{ padding: 10 }}>User</th>
                    <th style={{ padding: 10 }}>Badge</th>
                    <th style={{ padding: 10 }}>Category</th>
                    <th style={{ padding: 10 }}>Status</th>
                    <th style={{ padding: 10 }}>Sent</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentRequests.map((r) => (
                    <tr key={r.id} style={{ borderBottom: '1px solid #fce7f3' }}>
                      <td style={{ padding: 10, color: '#831843', fontWeight: 600 }}>
                        {r.user?.name || r.user?.email || 'Unknown'}
                      </td>
                      <td style={{ padding: 10 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600, color: '#92400e' }}>
                          <Award size={13} /> {r.title}
                        </span>
                      </td>
                      <td style={{ padding: 10, textTransform: 'capitalize' }}>{r.category}</td>
                      <td style={{ padding: 10 }}>
                        <span style={{ padding: '2px 9px', borderRadius: 999, fontSize: 11, fontWeight: 700, textTransform: 'capitalize', ...STATUS_STYLE[r.status] }}>
                          {r.status}
                        </span>
                      </td>
                      <td style={{ padding: 10, color: '#9d174d' }}>{formatDate(r.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Give Badge Popup Modal */}
      {target && (
        <div
          style={modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !sending) setTarget(null);
          }}
        >
          <div style={modalCard} role="dialog" aria-modal="true" aria-labelledby="give-badge-title">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <h3 id="give-badge-title" style={{ margin: 0, color: '#831843', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Award size={20} /> Give Badge Request
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: '#be185d' }}>
                  Offering a badge to <strong>{target.user.name || target.user.email}</strong>. They will get a request to accept it on their profile.
                </p>
              </div>
              <button
                type="button"
                disabled={sending}
                onClick={() => setTarget(null)}
                aria-label="Close"
                style={{ border: 'none', background: '#fce7f3', color: '#be185d', width: 32, height: 32, borderRadius: 8, cursor: 'pointer', display: 'grid', placeItems: 'center', flexShrink: 0 }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={submitAward} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#9d174d', marginBottom: 6 }}>Quick suggestions</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {PRESET_BADGES.map((preset) => {
                    const selected = badgeTitle.trim().toLowerCase() === preset.toLowerCase();
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setBadgeTitle(preset);
                          setFormError('');
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '5px 10px',
                          borderRadius: 999,
                          border: selected ? '1px solid #db2777' : '1px solid #f9a8d4',
                          background: selected ? '#fce7f3' : '#fffafc',
                          color: selected ? '#9d174d' : '#be185d',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Award size={12} /> {preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600, color: '#9d174d' }}>
                Badge title
                <input
                  type="text"
                  value={badgeTitle}
                  onChange={(e) => {
                    setBadgeTitle(e.target.value);
                    if (formError) setFormError('');
                  }}
                  maxLength={80}
                  placeholder="e.g. Top Commenter"
                  required
                  style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid #f9a8d4', outline: 'none', fontSize: 14, marginTop: 0 }}
                />
              </label>

              <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600, color: '#9d174d' }}>
                Optional message
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={300}
                  rows={2}
                  placeholder="e.g. Thanks for being the most active commenter this week!"
                  style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid #f9a8d4', outline: 'none', fontSize: 14, resize: 'vertical', marginTop: 0 }}
                />
              </label>

              {formError && (
                <p style={{ margin: 0, color: '#b91c1c', fontSize: 13 }}>{formError}</p>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => setTarget(null)}
                  style={{ padding: '9px 16px', borderRadius: 10, border: '1px solid #f9a8d4', background: '#ffffff', color: '#9d174d', fontWeight: 600, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 18px', borderRadius: 10, border: 'none', background: '#db2777', color: '#ffffff', fontWeight: 700, cursor: sending ? 'wait' : 'pointer' }}
                >
                  <Award size={15} /> {sending ? 'Sending...' : 'Send badge request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
