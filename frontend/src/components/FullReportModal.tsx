import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  applyReportAction,
  getAdminReport,
  getEvidenceImageBlobUrl,
} from '../services/adminReportsApi';
import { errorMessage } from '../services/api';
import {
  AccusedHistory,
  AdminReportDetail,
  EvidenceItem,
  REPORT_ACTION_TYPES,
  ReportActionInput,
  ReportActionType,
} from '../types/reports';
import { formatMin } from '../utils/time';
import BlobImage from './BlobImage';
import Icon from './Icon';

interface Props {
  reportId: string;
  onClose: () => void;
  // Called after a moderation action succeeds so the table behind the popup can refresh.
  onChanged?: (message: string) => void;
}

const ACTION_LABEL: Record<ReportActionType, string> = {
  dismiss: 'Dismiss',
  warn: 'Warn',
  suspend: 'Suspend',
  mark_resolved: 'Mark resolved',
};

const ACTION_HINT: Record<ReportActionType, string> = {
  dismiss: 'Close the report with no action against the accused. The reporter is told no action was needed.',
  warn: 'Send the accused an official warning. They receive an in-app notification.',
  suspend: 'Temporarily suspend the accused’s account. They receive an in-app notification.',
  mark_resolved: 'Close the report as resolved without a new warning or suspension.',
};

const AUDIT_LABEL: Record<string, string> = {
  view_evidence: 'Viewed evidence',
  view_evidence_image: 'Viewed evidence image',
  dismiss: 'Dismissed report',
  warn: 'Issued warning',
  suspend: 'Suspended account',
  mark_resolved: 'Marked resolved',
};

const fmtDateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const isClosed = (d: AdminReportDetail) => d.status === 'resolved' || d.status === 'dismissed';

// ----------------------------------------------------------------------- evidence item

function EvidenceItemView({ item, reporterId }: { item: EvidenceItem; reporterId: string }) {
  const contextTag = item.isContext
    ? `Context · ${item.contextDirection === 'before' ? 'before' : 'after'}${item.contextIndex ? ` (${item.contextIndex})` : ''}`
    : 'Reported item';
  const mineForReporter = item.senderId === reporterId;
  const meta = (item.metadata ?? {}) as Record<string, unknown>;

  return (
    <div
      className={`ev-item ${item.isContext ? 'context' : 'primary'} ${item.itemType}`}
      aria-label={item.isContext ? `${contextTag} message` : 'Reported item'}
    >
      <div className="ev-tags">
        <span className={`ev-tag ${item.isContext ? 'ctx' : 'reported'}`}>{contextTag}</span>
        <span className="muted small">{fmtDateTime(item.originalCreatedAt)}</span>
      </div>

      {item.itemType === 'message' && (
        <div className={`ev-bubble-row ${mineForReporter ? 'mine' : ''}`}>
          <div className={`ev-bubble ${mineForReporter ? 'mine' : ''}`}>
            <div className="ev-sender muted small">
              {item.senderLabel || 'Unknown sender'}
              {item.senderId === reporterId ? ' (reporter)' : ''}
            </div>
            <div className="ev-text">{item.textContent ?? '(empty message)'}</div>
            <div className="ev-meta">{fmtTime(item.originalCreatedAt)}</div>
          </div>
        </div>
      )}

      {item.itemType === 'poke' && (
        <div className="ev-poke">
          <div className="ev-poke-route">
            <strong>{item.senderLabel || 'Unknown'}</strong>
            <span aria-hidden="true"> </span>
            <Icon name="arrow-right" size={14} />
            <span aria-hidden="true"> </span>
            <strong>{item.receiverLabel || 'Unknown'}</strong>
          </div>
          <div className="ev-poke-motive">{item.textContent || '(no motive)'}</div>
          <div className="ev-poke-when">
            {typeof meta.date === 'string' && (
              <>
                <Icon name="calendar" size={13} /> {String(meta.date)}{' '}
              </>
            )}
            {typeof meta.startMin === 'number' && typeof meta.endMin === 'number' && (
              <>
                · <Icon name="clock" size={13} /> {formatMin(meta.startMin)} – {formatMin(meta.endMin)}
              </>
            )}
            {typeof meta.status === 'string' && <> · status: {String(meta.status)}</>}
            {typeof meta.round === 'number' && meta.round > 0 && <> · round {String(meta.round)}</>}
          </div>
        </div>
      )}

      {item.itemType === 'post' && (
        <div className="ev-post">
          <div className="ev-sender muted small">
            <strong>{item.senderLabel || 'Unknown author'}</strong>
            {item.senderId === reporterId ? ' (reporter)' : ''}
            {meta.kind === 'instant' && ' · 24-hour instant'}
          </div>
          {item.textContent && <div className="ev-text">{item.textContent}</div>}
          {item.evidenceImageUrl ? (
            <BlobImage
              src={item.evidenceImageUrl}
              load={getEvidenceImageBlobUrl}
              alt="Reported post image (evidence copy)"
              className="ev-image"
              fallbackText="Evidence image unavailable"
            />
          ) : item.imageUrl ? (
            <p className="muted small">The post image could not be copied when the report was submitted.</p>
          ) : null}
        </div>
      )}

      {item.itemType === 'comment' && (
        <div className="ev-comment">
          <div className="ev-sender muted small">
            <strong>{item.senderLabel || 'Unknown commenter'}</strong>
            {item.senderId === reporterId ? ' (reporter)' : ''}
            {typeof meta.postAuthorLabel === 'string' && (
              <> · on a post by <strong>{meta.postAuthorLabel}</strong></>
            )}
          </div>
          <div className="ev-text">{item.textContent ?? '(empty comment)'}</div>
          <div className="ev-meta">{fmtTime(item.originalCreatedAt)}</div>
        </div>
      )}

      <div className="ev-captured muted small">
        Snapshot captured {fmtDateTime(item.capturedAt)} · original ID {item.originalItemId.slice(0, 8)}…
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------- history panel

function HistoryPanel({ history, severity }: { history: AccusedHistory; severity: AdminReportDetail['severity'] }) {
  const levelClass = severity.level.toLowerCase();
  return (
    <section className="fr-section fr-history" aria-labelledby="fr-history-title">
      <h3 id="fr-history-title">Accused history</h3>

      <div className={`severity-box severity-${levelClass}`}>
        <div className="severity-head">
          <span className="severity-label">Severity</span>
          <span className={`severity-pill ${levelClass}`}>{severity.level}</span>
          <span className="muted small">score {severity.score}</span>
        </div>
        {severity.reasons.length > 0 ? (
          <ul className="severity-reasons">
            {severity.reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        ) : (
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            No aggravating factors found.
          </p>
        )}
      </div>

      <div className="history-grid">
        <div className="history-stat">
          <span className="muted small">Previous valid reports</span>
          <strong>{history.previousValidCount}</strong>
        </div>
        <div className="history-stat">
          <span className="muted small">Dismissed reports</span>
          <strong>{history.dismissedCount}</strong>
        </div>
        <div className="history-stat">
          <span className="muted small">Warnings received</span>
          <strong>{history.warningsReceived}</strong>
        </div>
        <div className="history-stat">
          <span className="muted small">Ever suspended</span>
          <strong>{history.everSuspended ? `Yes — ${fmtDate(history.suspendedAt)}` : 'No'}</strong>
          {history.everSuspended && history.suspendedUntil && (
            <span className="muted small">Suspended until {fmtDateTime(history.suspendedUntil)}</span>
          )}
          {history.everSuspended && !history.suspendedUntil && (
            <span className="muted small">Indefinite block</span>
          )}
        </div>
        <div className="history-stat">
          <span className="muted small">Currently suspended</span>
          <strong>{history.currentlySuspended ? 'Yes' : 'No'}</strong>
          {history.currentlySuspended && history.suspensionReason && (
            <span className="muted small">Reason: {history.suspensionReason}</span>
          )}
        </div>
        <div className="history-stat">
          <span className="muted small">Users who blocked the accused</span>
          <strong>{history.blockedByCount}</strong>
        </div>
        <div className="history-stat">
          <span className="muted small">Reporter blocked the accused after this report</span>
          <strong>{history.reporterBlockedAccusedAfterReport ? 'Yes' : 'No'}</strong>
        </div>
        <div className="history-stat">
          <span className="muted small">Account status</span>
          <strong className="capitalize">{history.accountStatus || '—'}</strong>
        </div>
      </div>

      <div className="history-columns">
        <div>
          <h4>Previous valid reports</h4>
          {history.previousReports.length === 0 ? (
            <p className="muted small">No previous valid reports.</p>
          ) : (
            <ul className="history-list">
              {history.previousReports.map((r) => (
                <li key={r.id}>
                  <span className="history-main">
                    <strong>{r.category}</strong>
                    <span className="muted small">{fmtDate(r.date)}</span>
                  </span>
                  <span className={`status-pill status-${r.status}`}>{r.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h4>Warnings received</h4>
          {history.warnings.length === 0 ? (
            <p className="muted small">No warnings on record.</p>
          ) : (
            <ul className="history-list">
              {history.warnings.map((w, i) => (
                <li key={w.id ?? `legacy-${i}`}>
                  <span className="history-main">
                    <strong>{w.message}</strong>
                    <span className="muted small">
                      {w.category} · {fmtDate(w.createdAt)}
                      {w.admin ? ` · by ${w.admin.name || w.admin.email}` : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

// ----------------------------------------------------------------------- main modal

export default function FullReportModal({ reportId, onClose, onChanged }: Props) {
  const [detail, setDetail] = useState<AdminReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [action, setAction] = useState<ReportActionType | ''>('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState('');
  const [durationDays, setDurationDays] = useState('3');
  const [actionError, setActionError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState('');

  const load = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) setLoading(true);
      setLoadError('');
      try {
        setDetail(await getAdminReport(reportId));
      } catch (e) {
        setLoadError(errorMessage(e, 'Could not load this report.'));
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [reportId],
  );

  // Reset everything when another report is opened.
  useEffect(() => {
    setDetail(null);
    setLoading(true);
    setAction('');
    setNote('');
    setMessage('');
    setReason('');
    setDurationDays('3');
    setActionError('');
    setOutcome('');
    load();
  }, [load]);

  // Escape closes the popup unless an action is being applied.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [submitting, onClose]);

  async function submitAction(e: FormEvent) {
    e.preventDefault();
    if (!detail || !action || submitting) return;

    const noteText = note.trim();
    if (!noteText) {
      setActionError('An admin note is required for every action.');
      return;
    }
    let days: number | undefined;
    if (action === 'suspend') {
      days = Number(durationDays);
      if (!Number.isInteger(days) || days < 1 || days > 365) {
        setActionError('Enter a suspension duration between 1 and 365 days.');
        return;
      }
    }

    setSubmitting(true);
    setActionError('');
    setOutcome('');
    try {
      const input: ReportActionInput = { action, note: noteText };
      if (action === 'warn' && message.trim()) input.message = message.trim();
      if (action === 'suspend') {
        input.durationDays = days as number;
        if (reason.trim()) input.reason = reason.trim();
      }
      const result = await applyReportAction(detail.id, input);
      let summary = `${ACTION_LABEL[action]} applied.`;
      if (result.reporterNotified) summary += ' The reporter was notified.';
      if (result.accusedNotified) summary += ' The accused was notified.';
      setOutcome(summary);
      setAction('');
      setNote('');
      setMessage('');
      setReason('');
      onChanged?.(summary);
      await load(false);
    } catch (err) {
      setActionError(errorMessage(err, 'Could not apply the action. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  const closed = detail ? isClosed(detail) : false;
  const noteText = note.trim();
  const daysNumber = Number(durationDays);
  const daysValid = Number.isInteger(daysNumber) && daysNumber >= 1 && daysNumber <= 365;
  const canSubmit =
    Boolean(action) &&
    noteText.length > 0 &&
    noteText.length <= 1000 &&
    (action !== 'suspend' || daysValid) &&
    !submitting;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="modal full-report-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="full-report-title"
      >
        <div className="modal-head">
          <div>
            <h2 id="full-report-title">Full report</h2>
            {detail && <div className="muted small mono">Report ID: {detail.id}</div>}
          </div>
          <div className="fr-top-right">
            {detail && <span className={`status-pill status-${detail.status}`}>{detail.status}</span>}
            <button type="button" className="modal-x" aria-label="Close full report" onClick={onClose} disabled={submitting}>
              <Icon name="x" size={18} />
            </button>
          </div>
        </div>

        {loading && !detail && <p className="muted">Loading full report…</p>}

        {loadError && !detail && (
          <div className="inline-error-row" role="alert">
            <p className="error" style={{ margin: 0, flex: 1 }}>
              {loadError}
            </p>
            <button type="button" className="secondary" onClick={() => load()}>
              Retry
            </button>
          </div>
        )}

        {detail && (
          <>
            {outcome && (
              <p className="success-note" role="status">
                <Icon name="check-circle" size={16} /> {outcome}
              </p>
            )}
            {loadError && (
              <p className="error" role="alert">
                {loadError}
              </p>
            )}

            {/* ---- quick facts ---- */}
            <div className="fr-summary">
              <div>
                <span className="muted small">Category</span>
                <strong>{detail.category}</strong>
              </div>
              <div>
                <span className="muted small">Item type</span>
                <strong className="capitalize">{detail.itemType}</strong>
              </div>
              <div>
                <span className="muted small">Status</span>
                <strong className="capitalize">{detail.status}</strong>
              </div>
              <div>
                <span className="muted small">Reported on</span>
                <strong>{fmtDateTime(detail.createdAt)}</strong>
              </div>
              <div>
                <span className="muted small">Severity</span>
                <strong className={`severity-text ${detail.severity.level.toLowerCase()}`}>
                  {detail.severity.level}
                </strong>
              </div>
            </div>

            {/* ---- reporter and accused (full info) ---- */}
            <div className="fr-people">
              <div className="fr-person">
                <span className="fr-role reporter">Reporter</span>
                <strong>{detail.reporter.username || detail.reporter.name || 'Unknown'}</strong>
                <span className="fr-email">{detail.reporter.email || 'No email on record'}</span>
                <span className="muted small">
                  {[detail.reporter.role, detail.reporter.department].filter(Boolean).join(' · ') || '—'}
                </span>
              </div>
              <div className="fr-person">
                <span className="fr-role accused">Accused</span>
                <strong>{detail.accused.username || detail.accused.name || 'Unknown'}</strong>
                <span className="fr-email">{detail.accused.email || 'No email on record'}</span>
                <span className="muted small">
                  {[detail.accused.role, detail.accused.department].filter(Boolean).join(' · ') || '—'}
                  {detail.accused.status ? ` · account: ${detail.accused.status}` : ''}
                </span>
              </div>
            </div>

            {/* ---- category + reason ---- */}
            <section className="fr-section" aria-labelledby="fr-reason-title">
              <h3 id="fr-reason-title">Category and reporter’s reason</h3>
              <div className="fr-reason">
                <p>
                  <span className="muted small">Category: </span>
                  <strong>{detail.category}</strong>
                </p>
                <p>
                  <span className="muted small">Reporter’s reason: </span>
                  {detail.reason?.trim() ? detail.reason : <span className="muted">No reason provided.</span>}
                </p>
              </div>
            </section>

            {/* ---- evidence snapshot ---- */}
            <section className="fr-section" aria-labelledby="fr-evidence-title">
              <h3 id="fr-evidence-title">Reported item (evidence snapshot)</h3>
              <p className="muted small" style={{ marginTop: 0 }}>
                Captured by the server when the report was submitted. It stays intact even if the original item is
                edited or deleted. Only the reported item and its captured context are shown — never other
                conversations.
              </p>
              {detail.evidence.items.length === 0 ? (
                <div className="evidence-empty muted">
                  No evidence snapshot is stored for this report (it was submitted as a user-level report or before
                  item reporting existed).
                </div>
              ) : (
                <>
                  <div className="evidence-legend muted small">
                    {detail.evidence.primary && (
                      <span>
                        <span className="ev-tag reported">Reported item</span> highlighted
                      </span>
                    )}
                    {detail.evidence.hasContext && (
                      <span>
                        <span className="ev-tag ctx">Context</span> {detail.evidence.contextBeforeCount} before ·{' '}
                        {detail.evidence.contextAfterCount} after
                      </span>
                    )}
                  </div>
                  <div className="evidence-chat">
                    {detail.evidence.items.map((item) => (
                      <EvidenceItemView key={item.id} item={item} reporterId={detail.reporter.id} />
                    ))}
                  </div>
                </>
              )}
            </section>

            {/* ---- accused history + severity ---- */}
            <HistoryPanel history={detail.history} severity={detail.severity} />

            {/* ---- admin actions ---- */}
            <section className="fr-section fr-actions" aria-labelledby="fr-actions-title">
              <h3 id="fr-actions-title">Admin actions</h3>

              {closed ? (
                <div className="fr-closed">
                  <p style={{ margin: '0 0 6px' }}>
                    <strong>This report is closed.</strong>{' '}
                    <span className="capitalize">{detail.actionTaken || detail.status}</span>
                    {detail.resolvedAt ? ` on ${fmtDateTime(detail.resolvedAt)}` : ''}.
                  </p>
                  {detail.adminNote && (
                    <p style={{ margin: 0 }}>
                      <span className="muted small">Admin note: </span>
                      {detail.adminNote}
                    </p>
                  )}
                </div>
              ) : (
                <form onSubmit={submitAction} noValidate>
                  <div className="action-picker" role="group" aria-label="Choose a moderation action">
                    {REPORT_ACTION_TYPES.map((a) => (
                      <button
                        key={a}
                        type="button"
                        className={`action-chip action-${a} ${action === a ? 'on' : ''}`}
                        aria-pressed={action === a}
                        disabled={submitting}
                        onClick={() => {
                          setAction(a);
                          setActionError('');
                        }}
                      >
                        {ACTION_LABEL[a]}
                      </button>
                    ))}
                  </div>
                  {action && <p className="muted small action-hint">{ACTION_HINT[action]}</p>}

                  {action === 'warn' && (
                    <label>
                      Warning message <span className="muted small">(optional — defaults to the admin note)</span>
                      <textarea
                        value={message}
                        rows={2}
                        maxLength={500}
                        disabled={submitting}
                        placeholder="Message the accused will see in their notification"
                        onChange={(e) => setMessage(e.target.value)}
                      />
                    </label>
                  )}

                  {action === 'suspend' && (
                    <>
                      <label>
                        Duration (days) <span className="req">*</span>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          step={1}
                          value={durationDays}
                          disabled={submitting}
                          onChange={(e) => {
                            setDurationDays(e.target.value);
                            if (actionError) setActionError('');
                          }}
                        />
                      </label>
                      <label>
                        Reason shown to the accused <span className="muted small">(optional — defaults to the admin note)</span>
                        <input
                          value={reason}
                          maxLength={500}
                          disabled={submitting}
                          placeholder="For example: Harassment in chat"
                          onChange={(e) => setReason(e.target.value)}
                        />
                      </label>
                    </>
                  )}

                  <label>
                    Admin note <span className="req">*</span> <span className="muted small">(required for every action)</span>
                    <textarea
                      value={note}
                      rows={3}
                      maxLength={1000}
                      disabled={submitting}
                      required
                      placeholder="Explain why this action is being taken (kept in the audit log)"
                      onChange={(e) => {
                        setNote(e.target.value);
                        if (actionError) setActionError('');
                      }}
                    />
                  </label>

                  {actionError && (
                    <p className="error" role="alert">
                      {actionError}
                    </p>
                  )}

                  <div className="modal-actions">
                    <button type="button" className="secondary" onClick={onClose} disabled={submitting}>
                      Cancel
                    </button>
                    <button type="submit" disabled={!canSubmit}>
                      {submitting
                        ? 'Applying…'
                        : action
                          ? `Apply: ${ACTION_LABEL[action]}`
                          : 'Choose an action'}
                    </button>
                  </div>
                </form>
              )}
            </section>

            {/* ---- audit log ---- */}
            <section className="fr-section fr-audit" aria-labelledby="fr-audit-title">
              <h3 id="fr-audit-title">Audit log</h3>
              {detail.auditLog.length === 0 ? (
                <p className="muted small">No audit entries yet.</p>
              ) : (
                <ul className="audit-list">
                  {detail.auditLog.map((a) => (
                    <li key={a.id}>
                      <span className="audit-action">{AUDIT_LABEL[a.action] ?? a.action}</span>
                      <span className="audit-meta muted small">
                        {a.admin ? `${a.admin.name || a.admin.email}` : 'System'} · {fmtDateTime(a.createdAt)}
                      </span>
                      {a.details && <span className="audit-details small">{a.details}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        <div className="modal-actions fr-footer">
          <button type="button" className="secondary" onClick={onClose} disabled={submitting}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
