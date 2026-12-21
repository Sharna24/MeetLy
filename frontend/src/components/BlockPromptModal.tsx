import { useEffect, useState } from 'react';
import { errorMessage } from '../services/api';
import { blockUser } from '../services/blocksApi';
import Icon from './Icon';

interface Props {
  username: string;
  userId: string;
  onClose: () => void;
  onBlocked?: (userId: string) => void;
}

// Second popup after a report is submitted. Blocking is always optional and manual:
// nothing is blocked unless the user presses "Block" here.
export default function BlockPromptModal({ username, userId, onClose, onBlocked }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function block() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await blockUser(userId);
      if (onBlocked) onBlocked(userId);
      else onClose();
    } catch (e) {
      setError(errorMessage(e, 'Could not block this user. Please try again.'));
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
      <div className="modal block-prompt" role="dialog" aria-modal="true" aria-labelledby="block-prompt-title">
        <div className="modal-head">
          <h2 id="block-prompt-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="check-circle" size={22} /> Report submitted
          </h2>
          <button type="button" className="modal-x" aria-label="Close" onClick={onClose} disabled={busy}>
            <Icon name="x" size={18} />
          </button>
        </div>

        <p className="block-question">
          Do you also want to block <strong>{username}</strong>?
        </p>
        <p className="muted small">
          Blocking is optional. If you block them, they can no longer message, poke, or see your routine, free
          time, location, or posts — and you will no longer see theirs either. You can unblock them anytime in
          Settings <Icon name="arrow-right" size={12} /> Blocked users.
        </p>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            Not now
          </button>
          <button type="button" className="danger-solid" onClick={block} disabled={busy}>
            {busy ? 'Blocking…' : 'Block'}
          </button>
        </div>
      </div>
    </div>
  );
}
