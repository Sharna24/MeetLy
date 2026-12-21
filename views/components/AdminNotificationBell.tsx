import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  ADMIN_NOTIFICATIONS_CHANGED,
  getAdminNotifications,
  markAdminRead,
  markAllAdminRead,
} from '../../controllers/client/services/notificationsApi';
import { closeSocket, getSocket } from '../../controllers/client/services/socket';
import { NotificationItem, NotificationsOverview } from '../../models/types/notifications';
import { NOTIFICATION_ICONS } from './notificationIcons';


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

// The small icon for one alert, from the same set the user's Notifications page uses.
function NotifGlyph({ type }: { type: NotificationItem['type'] }) {
  const Icon = NOTIFICATION_ICONS[type]?.icon ?? Bell;
  return <Icon size={16} aria-hidden="true" />;
}

export default function AdminNotificationBell() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<NotificationsOverview>({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await getAdminNotifications();
      setOverview(data);
      setError('');
    } catch {
      // Keep the last good list; the bell simply stays as it was.
    }
  }, []);

  // Load now, every 30 seconds, and whenever another part of the app changes alerts.
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 30_000);
    const onChange = () => refresh();
    window.addEventListener(ADMIN_NOTIFICATIONS_CHANGED, onChange);
    return () => {
      clearInterval(timer);
      window.removeEventListener(ADMIN_NOTIFICATIONS_CHANGED, onChange);
    };
  }, [refresh]);

  // Live push from the Socket.IO gateway (admin-only channel), plus cleanup when unmounted.
  useEffect(() => {
    const socket = getSocket();
    const onNew = () => {
      refresh();
      window.dispatchEvent(new Event(ADMIN_NOTIFICATIONS_CHANGED));
    };
    socket.on('admin-notification:new', onNew);
    return () => {
      socket.off('admin-notification:new', onNew);
      closeSocket();
    };
  }, [refresh]);

  // Close the dropdown when clicking elsewhere or pressing Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const openItem = async (item: NotificationItem) => {
    setOpen(false);
    if (!item.read) {
      try {
        await markAdminRead(item.id);
      } catch {
        // Navigation still works even if marking read fails.
      }
      setOverview((prev) => ({
        unread: Math.max(0, prev.unread - 1),
        items: prev.items.map((n) => (n.id === item.id ? { ...n, read: true } : n)),
      }));
    }
    navigate(item.link || '/admin/tasks');
  };

  const handleMarkAll = async () => {
    try {
      await markAllAdminRead();
      setOverview((prev) => ({
        unread: 0,
        items: prev.items.map((n) => ({ ...n, read: true })),
      }));
    } catch {
      setError('Could not mark alerts as read.');
    }
  };

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <button
        type="button"
        aria-label={`Notifications${overview.unread > 0 ? `, ${overview.unread} unread` : ''}`}
        onClick={() => setOpen((v) => !v)}
        style={{
          position: 'relative',
          width: 42,
          height: 42,
          borderRadius: 12,
          border: '1px solid #c4b5fd',
          background: '#ffffff',
          color: '#6d28d9',
          fontSize: 18,
          cursor: 'pointer',
          display: 'grid',
          placeItems: 'center',
          boxShadow: '0 2px 8px rgba(124, 58, 237, 0.08)',
        }}
      >
        <Bell size={19} />
        {overview.unread > 0 && (
          <span
            style={{
              position: 'absolute',
              top: -6,
              right: -6,
              minWidth: 20,
              height: 20,
              padding: '0 5px',
              borderRadius: 999,
              background: '#dc2626',
              color: '#ffffff',
              fontSize: 11,
              fontWeight: 700,
              display: 'grid',
              placeItems: 'center',
              boxSizing: 'border-box',
              border: '2px solid #faf9ff',
            }}
          >
            {overview.unread > 99 ? '99+' : overview.unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          style={{
            position: 'absolute',
            right: 0,
            top: 'calc(100% + 10px)',
            width: 'min(370px, calc(100vw - 32px))',
            maxHeight: '70vh',
            overflowY: 'auto',
            background: '#ffffff',
            border: '1px solid #ddd6fe',
            borderRadius: 16,
            boxShadow: '0 18px 40px rgba(91, 33, 182, 0.18)',
            zIndex: 60,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '12px 14px',
              borderBottom: '1px solid #ede9fe',
              position: 'sticky',
              top: 0,
              background: '#ffffff',
            }}
          >
            <strong style={{ color: '#4c1d95', fontSize: 14 }}>
              Notifications
              {overview.unread > 0 && (
                <span style={{ color: '#7c3aed', fontWeight: 600 }}> · {overview.unread} new</span>
              )}
            </strong>
            {overview.unread > 0 && (
              <button
                type="button"
                onClick={handleMarkAll}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#7c3aed',
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Mark all read
              </button>
            )}
          </div>

          {error && (
            <div style={{ padding: '8px 14px', color: '#b91c1c', fontSize: 12 }}>{error}</div>
          )}

          {overview.items.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: '#6d28d9', fontSize: 13 }}>
              No notifications yet.
            </div>
          ) : (
            <div>
              {overview.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onClick={() => openItem(item)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    display: 'flex',
                    gap: 10,
                    alignItems: 'flex-start',
                    padding: '11px 14px',
                    border: 'none',
                    borderBottom: '1px solid #f5f3ff',
                    background: item.read ? '#ffffff' : '#faf9ff',
                    cursor: 'pointer',
                    font: 'inherit',
                  }}
                >
                  <span
                    style={{
                      width: 32,
                      height: 32,
                      flexShrink: 0,
                      borderRadius: 10,
                      background: '#ede9fe',
                      color: '#6d28d9',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 15,
                    }}
                  >
                    <NotifGlyph type={item.type} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span
                      style={{
                        display: 'block',
                        color: '#4c1d95',
                        fontSize: 13,
                        fontWeight: item.read ? 500 : 700,
                        lineHeight: 1.35,
                        wordBreak: 'break-word',
                      }}
                    >
                      {item.message}
                    </span>
                    <span style={{ display: 'block', marginTop: 3, color: '#6d28d9', fontSize: 11 }}>
                      {timeAgo(item.createdAt)}
                    </span>
                  </span>
                  {!item.read && (
                    <span
                      title="Unread"
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 999,
                        background: '#7c3aed',
                        marginTop: 5,
                        flexShrink: 0,
                      }}
                    />
                  )}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate('/admin/notifications');
            }}
            style={{
              width: '100%',
              padding: '10px 14px',
              border: 'none',
              borderTop: '1px solid #fce7f3',
              background: '#fffafc',
              color: '#be185d',
              fontWeight: 700,
              fontSize: 12,
              cursor: 'pointer',
              position: 'sticky',
              bottom: 0,
            }}
          >
            View all admin notifications
          </button>
        </div>
      )}
    </div>
  );
}
