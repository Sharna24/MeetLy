import { useCallback, useEffect, useState } from 'react';
import { Ban, ShieldCheck } from 'lucide-react';
import { errorMessage } from '../../controllers/client/services/api';
import { getBlockedUsers, unblockUser } from '../../controllers/client/services/blocksApi';
import { BlockedUserRow } from '../../models/types/reports';

const dateText = (iso: string) =>
  new Date(iso).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });

// Settings section: everyone I have blocked, with an Unblock button per user.
export default function BlockedUsers() {
  const [rows, setRows] = useState<BlockedUserRow[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setRows(await getBlockedUsers());
    } catch (e) {
      setError(errorMessage(e, 'Could not load your blocked users.'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function unblock(row: BlockedUserRow) {
    if (busyId) return;
    const name = row.user.name || row.user.email;
    setBusyId(row.user.id);
    setError('');
    setMessage('');
    try {
      await unblockUser(row.user.id);
      setRows((prev) => (prev ? prev.filter((r) => r.user.id !== row.user.id) : prev));
      setMessage(`${name} has been unblocked. You can now see each other's posts, routine and free time again.`);
    } catch (e) {
      setError(errorMessage(e, 'Could not unblock this user. Please try again.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="panel blocked-users" id="blocked-users" aria-labelledby="blocked-users-title">
      <div className="ghost-head">
        <div>
          <h2 id="blocked-users-title"><Ban size={20} /> Blocked users</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Users you have blocked. They cannot message, poke, or see your routine, free time, location, or posts —
            and you cannot see theirs. Your friendship is hidden while blocked and comes back when you unblock.
          </p>
        </div>
      </div>

      {message && (
        <p className="success-note" role="status">
          {message}
        </p>
      )}
      {error && (
        <div className="inline-error-row" role="alert">
          <p className="error" style={{ margin: 0, flex: 1 }}>
            {error}
          </p>
          {!rows && (
            <button type="button" className="secondary" onClick={load}>
              Retry
            </button>
          )}
        </div>
      )}

      {rows === null && !error && <p className="muted small">Loading blocked users…</p>}

      {rows !== null && rows.length === 0 && (
        <p className="muted blocked-empty">
          <ShieldCheck size={18} />
          You have not blocked anyone. When you report something, you can choose to block that user from the
          follow-up popup.
        </p>
      )}

      {rows !== null && rows.length > 0 && (
        <div className="blocked-list">
          {rows.map((row) => {
            const name = row.user.name || row.user.email;
            const busy = busyId === row.user.id;
            return (
              <div key={row.id} className="blocked-row">
                {row.user.avatarUrl ? (
                  <img className="avatar small-avatar" src={row.user.avatarUrl} alt="" referrerPolicy="no-referrer" />
                ) : (
                  <div className="avatar small-avatar initial">{name.charAt(0).toUpperCase()}</div>
                )}
                <div className="blocked-text">
                  <strong>{name}</strong>
                  <span className="muted small">{row.user.email}</span>
                  <span className="muted small">Blocked on {dateText(row.createdAt)}</span>
                </div>
                <button type="button" className="secondary" disabled={busy} onClick={() => unblock(row)}>
                  {busy ? 'Unblocking…' : 'Unblock'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
