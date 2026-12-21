import { FormEvent, useEffect, useState } from 'react';
import { Flag, ShieldAlert, X } from 'lucide-react';
import { errorMessage } from '../services/api';
import { createUserReport } from '../services/reportsApi';
import { REPORT_CATEGORIES, ReportCategory } from '../types/reports';

interface Props {
  user: { id: string; name: string };
  onClose: () => void;
  onSubmitted: () => void;
}

// "Report this person" popup used on the Friends page (a report about a user, not one message).
// Same categories and rules as the message/poke report popup.
export default function UserReportModal({ user, onClose, onSubmitted }: Props) {
  const [category, setCategory] = useState<ReportCategory | ''>('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const reasonRequired = category === 'Other';

  // Escape closes the popup (unless the report is being sent).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const text = reason.trim();
    if (!category) return setError('Please choose a category.');
    if (reasonRequired && !text) return setError('Please describe what happened when choosing "Other".');
    setBusy(true);
    setError('');
    try {
      await createUserReport({ reportedUserId: user.id, category, note: text });
      onSubmitted();
    } catch (err) {
      setError(errorMessage(err, 'Could not submit your report. Please try again.'));
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="user-report-title">
        <div className="modal-head">
          <div>
            <h2 id="user-report-title"><Flag size={20} /> Report {user.name}</h2>
            <p className="muted small" style={{ margin: 0 }}>Tell the admins what went wrong. They review every report.</p>
          </div>
          <button type="button" className="modal-x" aria-label="Close report popup" onClick={onClose} disabled={busy}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} noValidate>
          <fieldset className="report-fieldset">
            <legend>
              Category <span className="req">*</span>
            </legend>
            <div className="report-cats" role="radiogroup" aria-label="Report category">
              {REPORT_CATEGORIES.map((c) => (
                <label key={c} className={`report-cat ${category === c ? 'on' : ''}`}>
                  <input
                    type="radio"
                    name="user-report-category"
                    value={c}
                    checked={category === c}
                    disabled={busy}
                    onChange={() => {
                      setCategory(c);
                      setError('');
                    }}
                  />
                  <span>{c}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className="report-reason-label" htmlFor="user-report-reason">
            What happened? {reasonRequired ? <span className="req">*</span> : <span className="muted small">(optional)</span>}
            <textarea
              id="user-report-reason"
              value={reason}
              rows={3}
              maxLength={500}
              disabled={busy}
              placeholder="Add any details that may help the admins"
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError('');
              }}
            />
          </label>
          <div className="report-count muted small">{reason.length} / 500</div>

          <p className="report-consent"><ShieldAlert size={16} /> This report goes to the Meetly admins for review.</p>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          <div className="modal-actions">
            <button type="button" className="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" disabled={busy}>
              <Flag size={16} /> {busy ? 'Submitting…' : 'Submit report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
