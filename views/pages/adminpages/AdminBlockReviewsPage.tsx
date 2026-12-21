import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Flag, Ghost, ShieldCheck, UserRound, X } from 'lucide-react';
import { errorMessage } from '../../../controllers/client/services/api';
import {
  getBlockReviews,
  rejectBlockReview,
  unblockBlockReview,
} from '../../../controllers/client/services/blockReviewsApi';
import { ADMIN_NOTIFICATIONS_CHANGED } from '../../../controllers/client/services/notificationsApi';
import { BlockReviewItem, BlockReviewStatus } from '../../../models/types/blockReviews';

type TabKey = 'pending' | 'approved' | 'rejected' | 'all';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Unblocked' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
];

const STATUS_STYLES: Record<BlockReviewStatus, React.CSSProperties> = {
  pending: { background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' },
  approved: { background: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0' },
  rejected: { background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca' },
};

const STATUS_LABELS: Record<BlockReviewStatus, string> = {
  pending: 'Pending review',
  approved: 'Approved · Unblocked',
  rejected: 'Rejected',
};

const badgeBase: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '3px 9px',
  borderRadius: 999,
  fontSize: 11,
  fontWeight: 700,
  whiteSpace: 'nowrap',
};

const modalOverlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(31, 27, 45, 0.45)',
  display: 'grid',
  placeItems: 'center',
  padding: 16,
  zIndex: 85,
};

const modalCard: React.CSSProperties = {
  width: 'min(620px, 100%)',
  maxHeight: '90vh',
  overflowY: 'auto',
  background: '#ffffff',
  borderRadius: 18,
  border: '1px solid #ddd6fe',
  padding: 22,
  boxSizing: 'border-box',
  boxShadow: '0 24px 60px rgba(31, 27, 45, 0.25)',
};

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminBlockReviewsPage() {
  const [requests, setRequests] = useState<BlockReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [activeTab, setActiveTab] = useState<TabKey>('pending');
  const [selected, setSelected] = useState<BlockReviewItem | null>(null);
  const [action, setAction] = useState<'unblock' | 'reject' | null>(null);
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    try {
      const rows = await getBlockReviews();
      setRequests(rows);
      setError('');
      setSelected((current) => (current ? rows.find((r) => r.id === current.id) ?? current : current));
    } catch (e) {
      setError(errorMessage(e, 'Could not load block review requests.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const result: Record<TabKey, number> = {
      pending: 0,
      approved: 0,
      rejected: 0,
      all: requests.length,
    };
    for (const r of requests) result[r.status] += 1;
    return result;
  }, [requests]);

  const visible = useMemo(
    () => (activeTab === 'all' ? requests : requests.filter((r) => r.status === activeTab)),
    [requests, activeTab],
  );

  const openRequest = (request: BlockReviewItem) => {
    setSelected(request);
    setActionError('');
  };

  const handleDecision = async (decision: 'unblock' | 'reject') => {
    if (!selected) return;
    setAction(decision);
    setActionError('');
    setError('');
    setSuccess('');
    try {
      if (decision === 'unblock') {
        await unblockBlockReview(selected.id);
        setSuccess(`${selected.user?.name || selected.email} has been unblocked and can sign in again.`);
      } else {
        await rejectBlockReview(selected.id);
        setSuccess(`The block review request from ${selected.user?.name || selected.email} was rejected.`);
      }
      setSelected(null);
      window.dispatchEvent(new Event(ADMIN_NOTIFICATIONS_CHANGED));
      await load();
    } catch (e) {
      setActionError(errorMessage(e, 'Could not process this request.'));
      await load();
    } finally {
      setAction(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #ddd6fe',
          borderRadius: 16,
          padding: 18,
        }}
      >
        <h3 style={{ margin: 0, color: '#5b21b6' }}>Block Review Requests</h3>
        <p style={{ margin: '4px 0 0', color: '#6d28d9', fontSize: 13 }}>
          Blocked users can ask for their block to be reviewed. Open a request to see the report
          behind the block, then unblock the user or reject the request.
        </p>
      </div>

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
      {success && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            color: '#166534',
            fontSize: 13,
          }}
        >
          {success}
        </div>
      )}

      <div
        role="tablist"
        aria-label="Block review filters"
        style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          background: '#ffffff',
          border: '1px solid #ddd6fe',
          borderRadius: 14,
          padding: 8,
        }}
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                borderRadius: 10,
                border: active ? '1px solid #c4b5fd' : '1px solid transparent',
                background: active ? '#ede9fe' : 'transparent',
                color: active ? '#6d28d9' : '#5b21b6',
                fontWeight: active ? 700 : 500,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {tab.label}
              <span
                style={{
                  minWidth: 20,
                  padding: '1px 6px',
                  borderRadius: 999,
                  fontSize: 11,
                  background: tab.key === 'pending' && counts.pending > 0 ? '#dc2626' : '#ede9fe',
                  color: tab.key === 'pending' && counts.pending > 0 ? '#ffffff' : '#6d28d9',
                  boxSizing: 'border-box',
                }}
              >
                {counts[tab.key]}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <p style={{ color: '#5b21b6' }}>Loading block review requests...</p>
      ) : visible.length === 0 ? (
        <div
          style={{
            background: '#ffffff',
            border: '1px dashed #c4b5fd',
            borderRadius: 16,
            padding: 36,
            textAlign: 'center',
            color: '#6d28d9',
          }}
        >
          <div style={{ marginBottom: 8 }}><ShieldCheck size={30} /></div>
          <strong style={{ color: '#5b21b6' }}>
            {activeTab === 'pending' ? 'No pending block review requests' : 'Nothing here yet'}
          </strong>
          <p style={{ margin: '6px 0 0', fontSize: 13 }}>
            When a blocked user asks for a review, it will appear here and an admin task will remind you.
          </p>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
            gap: 14,
          }}
        >
          {visible.map((request) => (
            <button
              key={request.id}
              type="button"
              onClick={() => openRequest(request)}
              style={{
                textAlign: 'left',
                font: 'inherit',
                background: '#ffffff',
                border: request.status === 'pending' ? '1px solid #c4b5fd' : '1px solid #ddd6fe',
                borderRadius: 16,
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                cursor: 'pointer',
                boxShadow:
                  request.status === 'pending'
                    ? '0 6px 18px rgba(124, 58, 237, 0.1)'
                    : '0 4px 14px rgba(124, 58, 237, 0.04)',
                minWidth: 0,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 0 }}>
                  {request.user?.avatarUrl ? (
                    <img
                      src={request.user.avatarUrl}
                      alt=""
                      style={{ width: 38, height: 38, borderRadius: 999, objectFit: 'cover', flexShrink: 0 }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 999,
                        background: '#ede9fe',
                        display: 'grid',
                        placeItems: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <UserRound size={20} />
                    </div>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: '#4c1d95', fontSize: 14, wordBreak: 'break-word' }}>
                      {request.user?.name || 'Unnamed user'}
                    </div>
                    <div style={{ color: '#6d28d9', fontSize: 12, wordBreak: 'break-all' }}>
                      {request.email}
                    </div>
                  </div>
                </div>
                <span style={{ ...badgeBase, ...STATUS_STYLES[request.status] }}>
                  {request.status === 'pending' ? 'Pending' : request.status === 'approved' ? 'Unblocked' : 'Rejected'}
                </span>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {request.report ? (
                  <span style={{ ...badgeBase, background: '#faf9ff', color: '#5b21b6', border: '1px solid #ddd6fe' }}>
                    <Flag size={13} className="ico-inline" /> {request.report.category}
                  </span>
                ) : (
                  <span style={{ ...badgeBase, background: '#f3f4f6', color: '#4b5563', border: '1px solid #e5e7eb' }}>
                    No linked report
                  </span>
                )}
                {request.user?.status === 'blocked' && (
                  <span style={{ ...badgeBase, background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca' }}>
                    Blocked
                  </span>
                )}
                {request.user?.ghostMode && (
                  <span style={{ ...badgeBase, background: '#ede9fe', color: '#5b21b6', border: '1px solid #ddd6fe' }}>
                    <Ghost size={13} className="ico-inline" /> Ghost Mode
                  </span>
                )}
              </div>

              <div style={{ fontSize: 12, color: '#5b21b6' }}>
                Requested {formatDate(request.createdAt)}
              </div>

              <div
                style={{
                  marginTop: 'auto',
                  paddingTop: 8,
                  borderTop: '1px solid #ede9fe',
                  color: '#6d28d9',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {request.status === 'pending' ? 'Click to review' : 'View details'} <ArrowRight size={14} className="ico-inline" />
              </div>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <div
          style={modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !action) setSelected(null);
          }}
        >
          <div style={modalCard} role="dialog" aria-modal="true" aria-labelledby="block-review-title">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
              <div>
                <h3 id="block-review-title" style={{ margin: 0, color: '#4c1d95' }}>
                  Block Review Request
                </h3>
                <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ ...badgeBase, ...STATUS_STYLES[selected.status] }}>
                    {STATUS_LABELS[selected.status]}
                  </span>
                  <span style={{ ...badgeBase, background: '#ede9fe', color: '#5b21b6', border: '1px solid #ddd6fe' }}>
                    Requested {formatDate(selected.createdAt)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={!!action}
                onClick={() => setSelected(null)}
                aria-label="Close block review details"
                style={{
                  border: 'none',
                  background: '#ede9fe',
                  color: '#6d28d9',
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                <X size={16} className="ico-block" />
              </button>
            </div>

            {actionError && (
              <div
                style={{
                  marginTop: 12,
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  fontSize: 13,
                }}
              >
                {actionError}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                gap: 12,
                alignItems: 'center',
                margin: '16px 0 12px',
                padding: 12,
                borderRadius: 12,
                background: '#faf9ff',
                border: '1px solid #ede9fe',
              }}
            >
              {selected.user?.avatarUrl ? (
                <img
                  src={selected.user.avatarUrl}
                  alt=""
                  style={{ width: 52, height: 52, borderRadius: 999, objectFit: 'cover' }}
                />
              ) : (
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 999,
                    background: '#ede9fe',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 22,
                  }}
                >
                  <UserRound size={22} />
                </div>
              )}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, color: '#4c1d95', fontSize: 16, wordBreak: 'break-word' }}>
                  {selected.user?.name || 'Unnamed user'}
                </div>
                <div style={{ color: '#6d28d9', fontSize: 13, wordBreak: 'break-all' }}>
                  {selected.user?.email || selected.email}
                </div>
                <div style={{ color: '#5b21b6', fontSize: 12, marginTop: 2 }}>
                  {selected.user?.role || 'user'}
                  {selected.user?.department ? ` · ${selected.user.department}` : ''}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                gap: 8,
                marginBottom: 16,
                fontSize: 12,
              }}
            >
              <div style={{ background: '#faf9ff', borderRadius: 10, padding: 10 }}>
                <div style={{ color: '#6d28d9', fontWeight: 700, textTransform: 'uppercase', fontSize: 10 }}>
                  Account status
                </div>
                <div
                  style={{
                    marginTop: 3,
                    fontWeight: 700,
                    color: selected.user?.status === 'blocked' ? '#b91c1c' : '#166534',
                    textTransform: 'capitalize',
                  }}
                >
                  {selected.user?.status || '—'}
                </div>
              </div>
              <div style={{ background: '#faf9ff', borderRadius: 10, padding: 10 }}>
                <div style={{ color: '#6d28d9', fontWeight: 700, textTransform: 'uppercase', fontSize: 10 }}>
                  Warnings / Blocks
                </div>
                <div style={{ marginTop: 3, fontWeight: 700, color: '#4c1d95' }}>
                  {selected.user?.warningCount ?? 0} / {selected.user?.blockCount ?? 0}
                </div>
              </div>
              <div style={{ background: '#faf9ff', borderRadius: 10, padding: 10 }}>
                <div style={{ color: '#6d28d9', fontWeight: 700, textTransform: 'uppercase', fontSize: 10 }}>
                  Email submitted
                </div>
                <div style={{ marginTop: 3, fontWeight: 700, color: '#4c1d95', wordBreak: 'break-all' }}>
                  {selected.email}
                </div>
              </div>
            </div>

            {/* Why the account was blocked: the note/reason recorded at moderation time. */}
            <div style={{ marginBottom: 16 }}>
              <h4 style={{ margin: '0 0 8px', color: '#5b21b6', fontSize: 14 }}>
                Why this account is blocked
              </h4>
              <div
                style={{
                  border: '1px solid #ddd6fe',
                  borderRadius: 12,
                  padding: 14,
                  background: '#fcfbff',
                  display: 'grid',
                  gap: 8,
                  fontSize: 13,
                  color: '#4a4560',
                }}
              >
                <div style={{ background: '#ffffff', borderRadius: 10, padding: 10, border: '1px solid #ede9fe' }}>
                  <div style={{ color: '#6d28d9', fontWeight: 700, marginBottom: 4 }}>
                    Block / suspension reason
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                    {selected.user?.suspensionReason ||
                      selected.report?.adminNote ||
                      'No reason note was recorded when this account was blocked.'}
                  </div>
                </div>
                <div style={{ color: '#5b21b6', display: 'grid', gap: 2 }}>
                  <div>
                    <strong>Blocked on:</strong> {formatDate(selected.user?.suspendedAt ?? null)}
                  </div>
                  <div>
                    <strong>Blocked until:</strong>{' '}
                    {selected.user?.suspendedUntil
                      ? formatDate(selected.user.suspendedUntil)
                      : 'Indefinite — until an admin unblocks the account'}
                  </div>
                  {selected.report?.handledBy && (
                    <div>
                      <strong>Action taken by:</strong>{' '}
                      {selected.report.handledBy.name
                        ? `${selected.report.handledBy.name} (${selected.report.handledBy.email})`
                        : selected.report.handledBy.email}
                      {selected.report.handledAt ? ` on ${formatDate(selected.report.handledAt)}` : ''}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <h4 style={{ margin: '0 0 8px', color: '#5b21b6', fontSize: 14 }}>
                Report behind this block
              </h4>
              {selected.report ? (
                <div
                  style={{
                    border: '1px solid #ddd6fe',
                    borderRadius: 12,
                    padding: 14,
                    background: '#fcfbff',
                    display: 'grid',
                    gap: 8,
                    fontSize: 13,
                  }}
                >
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ ...badgeBase, background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca' }}>
                      <Flag size={13} className="ico-inline" /> {selected.report.category}
                    </span>
                    <span style={{ ...badgeBase, background: '#ede9fe', color: '#5b21b6', border: '1px solid #ddd6fe', textTransform: 'capitalize' }}>
                      Report status: {selected.report.status}
                    </span>
                  </div>
                  <div style={{ color: '#5b21b6' }}>
                    <strong>Reported by:</strong>{' '}
                    {selected.report.reporter
                      ? selected.report.reporter.name
                        ? `${selected.report.reporter.name} (${selected.report.reporter.email})`
                        : selected.report.reporter.email
                      : 'Unknown user'}
                  </div>
                  <div style={{ color: '#5b21b6' }}>
                    <strong>Reported on:</strong> {formatDate(selected.report.createdAt)}
                  </div>
                  {selected.report.actionTaken && (
                    <div style={{ color: '#5b21b6' }}>
                      <strong>Action taken:</strong> {selected.report.actionTaken}
                      {selected.report.resolvedAt ? ` on ${formatDate(selected.report.resolvedAt)}` : ''}
                    </div>
                  )}
                  <div style={{ background: '#ffffff', borderRadius: 10, padding: 10, border: '1px solid #ede9fe' }}>
                    <div style={{ color: '#6d28d9', fontWeight: 700, marginBottom: 4 }}>Report details</div>
                    <div style={{ color: '#4a4560', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                      {selected.report.note}
                    </div>
                  </div>
                  {selected.report.adminNote && (
                    <div style={{ background: '#ffffff', borderRadius: 10, padding: 10, border: '1px solid #ede9fe' }}>
                      <div style={{ color: '#6d28d9', fontWeight: 700, marginBottom: 4 }}>
                        Admin note (why the report was actioned)
                      </div>
                      <div style={{ color: '#4a4560', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                        {selected.report.adminNote}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    border: '1px dashed #c4b5fd',
                    borderRadius: 12,
                    padding: 14,
                    color: '#6d28d9',
                    fontSize: 13,
                    background: '#fcfbff',
                  }}
                >
                  {selected.user?.suspensionReason
                    ? `This account was blocked directly by an admin. No report is attached. Reason recorded: ${selected.user.suspensionReason}`
                    : 'This account was blocked directly by an admin, so there is no report attached and no reason note was recorded.'}
                </div>
              )}
            </div>

            {selected.status === 'pending' ? (
              <>
                <p style={{ margin: '0 0 12px', color: '#4a4560', fontSize: 13, lineHeight: 1.5 }}>
                  <strong>Unblock</strong> immediately lets this user sign in again.{' '}
                  <strong>Reject</strong> keeps the account blocked and shows a rejection popup if
                  they try to log in.
                </p>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={!!action}
                    onClick={() => handleDecision('reject')}
                    style={{
                      padding: '10px 16px',
                      borderRadius: 10,
                      border: '1px solid #fecaca',
                      background: '#ffffff',
                      color: '#b91c1c',
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: action ? 'wait' : 'pointer',
                      opacity: action ? 0.7 : 1,
                    }}
                  >
                    {action === 'reject' ? 'Rejecting...' : 'Reject'}
                  </button>
                  <button
                    type="button"
                    disabled={!!action}
                    onClick={() => handleDecision('unblock')}
                    style={{
                      padding: '10px 18px',
                      borderRadius: 10,
                      border: 'none',
                      background: '#16a34a',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: action ? 'wait' : 'pointer',
                      opacity: action ? 0.7 : 1,
                    }}
                  >
                    {action === 'unblock' ? 'Unblocking...' : 'Unblock user'}
                  </button>
                </div>
              </>
            ) : (
              <div
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: selected.status === 'approved' ? '#f0fdf4' : '#fef2f2',
                  border: `1px solid ${selected.status === 'approved' ? '#bbf7d0' : '#fecaca'}`,
                  color: selected.status === 'approved' ? '#166534' : '#b91c1c',
                  fontSize: 13,
                }}
              >
                {selected.status === 'approved'
                  ? 'This appeal was approved and the user was unblocked.'
                  : 'This appeal was rejected; the user remains blocked.'}
                {selected.reviewedAt && (
                  <div style={{ marginTop: 4, opacity: 0.85 }}>
                    Reviewed {formatDate(selected.reviewedAt)}
                    {selected.reviewedBy
                      ? ` by ${selected.reviewedBy.name || selected.reviewedBy.email}`
                      : ''}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
