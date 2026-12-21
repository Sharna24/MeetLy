 import { Fragment, useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Flower2, Ghost, LogOut, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../../controllers/client/context/AuthContext';
import { getPokeCount, POKES_CHANGED } from '../../controllers/client/services/pokesApi';
import { getUnreadCount, NOTIFICATIONS_CHANGED } from '../../controllers/client/services/notificationsApi';
import { CHAT_CHANGED, getChatUnread } from '../../controllers/client/services/chatApi';
import { closeSocket, getSocket } from '../../controllers/client/services/socket';
import { navItems } from '../../controllers/client/routes/navItems';

interface Props {
  open: boolean;          // is the menu open? (only matters on phones)
  onNavigate: () => void; // called when a link is clicked, so the phone menu can close
}

export default function Sidebar({ open, onNavigate }: Props) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [pokeCount, setPokeCount] = useState(0); // pokes waiting for my answer
  const [unreadCount, setUnreadCount] = useState(0); // notifications I have not read
  const [chatCount, setChatCount] = useState(0); // chat messages I have not read

  // The chat number: now, whenever chat says "something changed", and every 30 seconds.
  useEffect(() => {
    let current = true;
    const refresh = () => getChatUnread().then((n) => current && setChatCount(n)).catch(() => {});
    refresh();
    const timer = setInterval(refresh, 30_000);
    window.addEventListener(CHAT_CHANGED, refresh);
    return () => { current = false; clearInterval(timer); window.removeEventListener(CHAT_CHANGED, refresh); };
  }, [location.pathname]);

  // The live connection is opened once while you are logged in. When a message arrives or is read,
  // it tells the chat number to refresh. It is closed again when you log out.
  useEffect(() => {
    const socket = getSocket();
    const bump = () => window.dispatchEvent(new Event(CHAT_CHANGED));
    const bumpNotifs = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
    socket.on('chat:new', bump);
    socket.on('chat:read', bump);
    socket.on('chat:deleted', bump);
    socket.on('notification:new', bumpNotifs);
    socket.on('group:new', bump);
    socket.on('group:read', bump);
    socket.on('group:deleted', bump);
    socket.on('group:changed', bump);
    return () => {
      socket.off('chat:new', bump);
      socket.off('chat:read', bump);
      socket.off('chat:deleted', bump);
      socket.off('notification:new', bumpNotifs);
      socket.off('group:new', bump);
      socket.off('group:read', bump);
      socket.off('group:deleted', bump);
      socket.off('group:changed', bump);
      closeSocket();
    };
  }, []);

  // Same idea for the notification number: now, on every page change, after a change, every 30 seconds.
  useEffect(() => {
    let current = true;
    const refresh = () => getUnreadCount().then((n) => current && setUnreadCount(n)).catch(() => {});
    refresh();
    const timer = setInterval(refresh, 30_000);
    window.addEventListener(NOTIFICATIONS_CHANGED, refresh);
    return () => { current = false; clearInterval(timer); window.removeEventListener(NOTIFICATIONS_CHANGED, refresh); };
  }, [location.pathname]);

  // Ask for the number now, whenever the page changes, after a poke changes, and every 30 seconds.
  useEffect(() => {
    let current = true;
    const refresh = () => getPokeCount().then((n) => current && setPokeCount(n)).catch(() => {});
    refresh();
    const timer = setInterval(refresh, 30_000);
    window.addEventListener(POKES_CHANGED, refresh); // the Pokes page says "something changed"
    return () => { current = false; clearInterval(timer); window.removeEventListener(POKES_CHANGED, refresh); };
  }, [location.pathname]);

  // The Privacy options are only listed while you are inside User Privacy, to keep the menu short.
  const inside = (path: string) => location.pathname === path || location.pathname.startsWith(`${path}/`);
  const initial = (user?.name || user?.email || '?').charAt(0).toUpperCase();

  return (
    <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Main menu">
      <div className="sidebar-top">
        <Link to="/" className="brand" onClick={onNavigate}>
          <span className="brand-mark"><Flower2 size={20} strokeWidth={2.2} /></span>
          Meetly
        </Link>
        <button type="button" className="icon-btn sidebar-close" aria-label="Close menu" onClick={onNavigate}>
          <X size={20} />
        </button>
      </div>

      <nav className="nav">
        {navItems.map((item) => (
          <Fragment key={item.path}>
            {item.section && <div className="nav-section">{item.section}</div>}
            <NavLink
              to={item.path}
              // "/" should only be active on the home page itself; a section with
              // children (User Privacy) highlights its child option when inside it.
              end={item.path === '/' || !!item.children}
              onClick={onNavigate}
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <span className="nav-icon"><item.icon size={18} /></span>
              {item.label}
              {item.path === '/pokes' && pokeCount > 0 && (
                <span className="nav-badge">{pokeCount}<span className="sr-only"> waiting for you</span></span>
              )}
              {item.path === '/notifications' && unreadCount > 0 && (
                <span className="nav-badge">{unreadCount}<span className="sr-only"> unread</span></span>
              )}
              {item.path === '/chat' && chatCount > 0 && (
                <span className="nav-badge">{chatCount}<span className="sr-only"> unread messages</span></span>
              )}
              {item.path === '/privacy' && user?.ghostMode && (
                <span className="nav-ghost" title="Ghost Mode is on">
                  <Ghost size={16} />
                  <span className="sr-only">Ghost Mode is on</span>
                </span>
              )}
            </NavLink>

            {item.children && inside(item.path) && (
              <div className="nav-children">
                {item.children.map((child) => (
                  <NavLink
                    key={child.path}
                    to={child.path}
                    end
                    onClick={onNavigate}
                    className={({ isActive }) => (isActive ? 'active' : '')}
                  >
                    <span className="nav-icon"><child.icon size={16} /></span>
                    {child.label}
                    {child.path === '/privacy/ghost-mode' && user?.ghostMode && (
                      <span className="nav-on">ON</span>
                    )}
                  </NavLink>
                ))}
              </div>
            )}
          </Fragment>
        ))}
        {user?.role === 'admin' && (
          <>
            <div className="nav-section">Admin</div>
            <NavLink
              to="/admin/dashboard"
              onClick={onNavigate}
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <span className="nav-icon"><ShieldCheck size={18} /></span>
              Admin Dashboard
            </NavLink>
          </>
        )}
      </nav>

      <div className="user-box">
        {user?.avatarUrl ? (
          <img className="avatar small-avatar" src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />
        ) : (
          <div className="avatar small-avatar initial">{initial}</div>
        )}
        <div className="user-text">
          <strong>{user?.name}</strong>
          <div className="user-role">
            {user?.role}
            {user?.ghostMode && <><span aria-hidden="true">·</span><Ghost size={13} /> Ghost Mode</>}
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={logout} aria-label="Log out" title="Log out">
          <LogOut size={18} />
        </button>
      </div>
    </aside>
  );
}