import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing, CheckCheck, Eraser, X } from 'lucide-react';
import { NotificationIcon } from '../components/notificationIcons';
import { errorMessage } from '../../controllers/client/services/api';
import { clearRead, getNotifications, markAllRead, markRead, NOTIFICATIONS_CHANGED, removeNotification } from '../../controllers/client/services/notificationsApi';
import { getSocket } from '../../controllers/client/services/socket';
import { NotificationItem, NotificationsOverview } from '../../models/types/notifications';

// "just now", "5 min ago", "3 h ago", "2 days ago", or the date for older alerts.
function timeAgo(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  return new Date(iso).toLocaleDateString();
}

export default function Notifications() {
  const navigate = useNavigate();
  const [data, setData] = useState<NotificationsOverview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getNotifications());
      setError('');
    } catch (e) {
      setError(errorMessage(e, 'Could not load your notifications'));
    }
  }, []);

  // Load now, every 30 seconds, and immediately on live updates.
  useEffect(() => {
    load();
    const timer = setInterval(load, 30_000);
    const onChange = () => load();
    window.addEventListener(NOTIFICATIONS_CHANGED, onChange);
    const socket = getSocket();
    const onNew = () => load();
    socket.on('notification:new', onNew);
    return () => {
      clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED, onChange);
      socket.off('notification:new', onNew);
    };
  }, [load]);

  async function act(job: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try { await job(); await load(); } catch (e) { setError(errorMessage(e, 'Something went wrong')); }
    setBusy(false);
  }

  // Clicking an alert marks it as read and opens the page it is about.
  async function open(n: NotificationItem) {
    if (!n.read) { try { await markRead(n.id); } catch { /* opening the page matters more */ } }
    navigate(n.link);
  }

  if (!data) return error ? <p className="error">{error}</p> : <p className="center muted">Loading your notifications…</p>;

  const hasRead = data.items.some((n) => n.read);

  return (
    <div>
      <div className="page-head">
        <h1>Notifications {data.unread > 0 && <span className="badge pink">{data.unread} new</span>}</h1>
        <div className="head-actions">
          {data.unread > 0 && <button className="secondary" disabled={busy} onClick={() => act(markAllRead)}><CheckCheck size={16} /> Mark all as read</button>}
          {hasRead && <button className="secondary" disabled={busy} onClick={() => act(clearRead)}><Eraser size={16} /> Clear read</button>}
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      {data.items.length === 0 ? (
        <div className="panel center empty-state">
          <div className="empty-icon"><BellRing /></div>
          <h2>You're all caught up</h2>
          <p className="muted">Nothing yet. You will see friend requests, comments, friends&apos; posts, poke replies, and unread chats here.</p>
        </div>
      ) : (
        <div className="panel">
          <div className="notifs">
            {data.items.map((n) => (
              <div key={n.id} className={`notif ${n.read ? '' : 'unread'}`}>
                <button type="button" className="notif-main" onClick={() => open(n)}>
                  <NotificationIcon type={n.type} />
                  <span className="notif-text">
                    <span className="notif-message">{n.message}</span>
                    <span className="muted small">{timeAgo(n.createdAt)}</span>
                  </span>
                  {!n.read && <span className="notif-dot" role="img" aria-label="Not read yet" />}
                </button>
                <button
                  type="button"
                  className="notif-x"
                  title="Remove"
                  aria-label="Remove this notification"
                  disabled={busy}
                  onClick={() => act(() => removeNotification(n.id))}
                >
                  <X size={17} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
