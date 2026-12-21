import { FormEvent, useEffect, useState } from 'react';
import { Flag, ShieldAlert, X } from 'lucide-react';
import { errorMessage } from '../../controllers/client/services/api';
import { createReport } from '../../controllers/client/services/reportsApi';
import {
  REPORT_CATEGORIES,
  ReportCategory,
  ReportCreated,
  ReportTarget,
} from '../../models/types/reports';

interface Props {
  target: ReportTarget;
  onClose: () => void;
  onSubmitted: (result: ReportCreated) => void;
}

const ITEM_LABEL: Record<ReportTarget['itemType'], string> = {
  message: 'message',
  poke: 'poke',
  post: 'post',
  comment: 'comment',
};

// "Report" popup opened by double-clicking a chat message, poke or post.
// Only the item's id, the category and the optional reason are sent to the server.
export default function ReportModal({ target, onClose, onSubmitted }: Props) {
  const [category, setCategory] = useState<ReportCategory | ''>('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Start fresh if the popup is reused for another item.
  useEffect(() => {
    setCategory('');
    setReason('');
    setError('');
    setBusy(false);
  }, [target.itemType, target.itemId]);

  // Escape closes the popup (unless a report is being submitted).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const reasonRequired = category === 'Other';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const text = reason.trim();
    if (!category) {
      setError('Please choose a category.');
      return;
    }
    if (reasonRequired && !text) {
      setError('Please describe the reason when choosing "Other".');
      return;
    }
    if (text.length > 500) {
      setError('Reason must be 500 characters or less.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const result = await createReport({
        itemType: target.itemType,
        itemId: target.itemId,
        category,
        reason: text || undefined,
      });
      onSubmitted(result);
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
      <div className="modal report-modal" role="dialog" aria-modal="true" aria-labelledby="report-modal-title">
        <div className="modal-head">
          <div>
            <h2 id="report-modal-title"><Flag size={20} /> Report {ITEM_LABEL[target.itemType]}</h2>
            <p className="muted small" style={{ margin: 0 }}>
              Reporting content from <strong>{target.accusedName}</strong>
            </p>
          </div>
          <button type="button" className="modal-x" aria-label="Close report popup" onClick={onClose} disabled={busy}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} noValidate>
          {target.preview && (
            <div className="report-preview" aria-label="Reported content preview">
              <span className="muted small">Reported {ITEM_LABEL[target.itemType]}</span>
              <p>{target.preview}</p>
            </div>
          )}

          <fieldset className="report-fieldset">
            <legend>
              Category <span className="req">*</span>
            </legend>
            <div className="report-cats" role="radiogroup" aria-label="Report category">
              {REPORT_CATEGORIES.map((c) => (
                <label key={c} className={`report-cat ${category === c ? 'on' : ''}`}>
                  <input
                    type="radio"
                    name="report-category"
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

          <label className="report-reason-label" htmlFor="report-reason">
            Reason {reasonRequired ? <span className="req">*</span> : <span className="muted small">(optional)</span>}
            <textarea
              id="report-reason"
              value={reason}
              rows={3}
              maxLength={500}
              disabled={busy}
              required={reasonRequired}
              placeholder={reasonRequired ? 'Tell the admins what happened…' : 'Add any details that may help the admins (optional)'}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError('');
              }}
            />
          </label>
          <div className="report-count muted small">{reason.length} / 500</div>

          <p className="report-consent"><ShieldAlert size={16} /> The reported content will be shared with admins.</p>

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
