import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Eraser, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { NOTIFICATION_ICONS } from '../../components/notificationIcons';
import { errorMessage } from '../../../controllers/client/services/api';
import {
  ADMIN_NOTIFICATIONS_CHANGED,
  clearAdminRead,
  getAdminNotifications,
  markAdminRead,
  markAllAdminRead,
  removeAdminNotification,
} from '../../../controllers/client/services/notificationsApi';
import { getSocket } from '../../../controllers/client/services/socket';
import { NotificationItem, NotificationsOverview } from '../../../models/types/notifications';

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

function NotifGlyph({ type }: { type: NotificationItem['type'] }) {
  const Icon = NOTIFICATION_ICONS[type]?.icon ?? Bell;
  return <Icon size={18} aria-hidden="true" />;
}

// Dedicated Admin Notifications page inside the Admin Dashboard.
// Reads ONLY from /admin/notifications (separate admin_notifications table).
export default function AdminNotificationsPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<NotificationsOverview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getAdminNotifications());
      setError('');
    } catch (e) {
      setError(errorMessage(e, 'Could not load admin notifications.'));
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30_000);
    const onChange = () => load();
    window.addEventListener(ADMIN_NOTIFICATIONS_CHANGED, onChange);
    return () => {
      clearInterval(timer);
      window.removeEventListener(ADMIN_NOTIFICATIONS_CHANGED, onChange);
    };
  }, [load]);

  useEffect(() => {
    const socket = getSocket();
    const onNew = () => load();
    socket.on('admin-notification:new', onNew);
    return () => {
      socket.off('admin-notification:new', onNew);
    };
  }, [load]);

  async function act(job: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await job();
      await load();
    } catch (e) {
      setError(errorMessage(e, 'Could not update notifications.'));
    } finally {
      setBusy(false);
    }
  }

  async function open(item: NotificationItem) {
    if (!item.read) {
      try {
        await markAdminRead(item.id);
      } catch {
        // Still navigate even if marking read fails.
      }
    }
    navigate(item.link || '/admin/tasks');
  }

  if (!data) {
    return error ? <p style={{ color: '#b91c1c' }}>{error}</p> : <p style={{ color: '#9d174d' }}>Loading notifications...</p>;
  }

  const hasRead = data.items.some((n) => n.read);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #fbcfe8',
          borderRadius: 16,
          padding: 18,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div>
          <h3 style={{ margin: 0, color: '#9d174d' }}>
            Admin Notifications
            {data.unread > 0 && (
              <span
                style={{
                  marginLeft: 8,
                  padding: '2px 9px',
                  borderRadius: 999,
                  background: '#dc2626',
                  color: '#ffffff',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {data.unread} new
              </span>
            )}
          </h3>
          <p style={{ margin: '4px 0 0', color: '#be185d', fontSize: 13 }}>
            Reports received, block review appeals, and admin task alerts. Stored separately from regular user notifications.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {data.unread > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => act(markAllAdminRead)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid #f9a8d4',
                background: '#fff5f7',
                color: '#be185d',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              <CheckCheck size={16} /> Mark all as read
            </button>
          )}
          {hasRead && (
            <button
              type="button"
              disabled={busy}
              onClick={() => act(clearAdminRead)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid #f9a8d4',
                background: '#ffffff',
                color: '#9d174d',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              <Eraser size={16} /> Clear read
            </button>
          )}
        </div>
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

      {data.items.length === 0 ? (
        <div
          style={{
            background: '#ffffff',
            border: '1px dashed #f9a8d4',
            borderRadius: 16,
            padding: 36,
            textAlign: 'center',
            color: '#be185d',
          }}
        >
          <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'center' }}>
            <Bell size={30} />
          </div>
          <strong style={{ color: '#9d174d' }}>No admin notifications yet</strong>
          <p style={{ margin: '6px 0 0', fontSize: 13 }}>
            New reports, block review appeals, and task reminders will appear here.
          </p>
        </div>
      ) : (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #fbcfe8',
            borderRadius: 16,
            overflow: 'hidden',
          }}
        >
          {data.items.map((item) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                borderBottom: '1px solid #fce7f3',
                background: item.read ? '#ffffff' : '#fff5f7',
              }}
            >
              <button
                type="button"
                onClick={() => open(item)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '14px 16px',
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  font: 'inherit',
                }}
              >
                <span
                  style={{
                    width: 36,
                    height: 36,
                    flexShrink: 0,
                    borderRadius: 10,
                    background: '#fce7f3',
                    color: '#be185d',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <NotifGlyph type={item.type} />
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span
                    style={{
                      display: 'block',
                      color: '#831843',
                      fontSize: 14,
                      fontWeight: item.read ? 500 : 700,
                      lineHeight: 1.35,
                      wordBreak: 'break-word',
                    }}
                  >
                    {item.message}
                  </span>
                  <span style={{ display: 'block', marginTop: 3, color: '#be185d', fontSize: 12 }}>
                    {timeAgo(item.createdAt)}
                  </span>
                </span>
                {!item.read && (
                  <span
                    title="Unread"
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 999,
                      background: '#db2777',
                      flexShrink: 0,
                    }}
                  />
                )}
              </button>
              <button
                type="button"
                title="Remove"
                aria-label="Remove this notification"
                disabled={busy}
                onClick={() => act(() => removeAdminNotification(item.id))}
                style={{
                  marginRight: 10,
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  border: 'none',
                  background: 'transparent',
                  color: '#be185d',
                  cursor: 'pointer',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
