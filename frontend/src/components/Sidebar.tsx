import { Fragment, useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import Icon from './Icon';
import { useAuth } from '../context/AuthContext';
import { getPokeCount, POKES_CHANGED } from '../services/pokesApi';
import { getUnreadCount, NOTIFICATIONS_CHANGED } from '../services/notificationsApi';
import { CHAT_CHANGED, getChatUnread } from '../services/chatApi';
import { closeSocket, getSocket } from '../services/socket';
import { navItems } from '../routes/navItems';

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
    socket.on('chat:new', bump);
    socket.on('chat:read', bump);
    socket.on('chat:deleted', bump);
    return () => { socket.off('chat:new', bump); socket.off('chat:read', bump); socket.off('chat:deleted', bump); closeSocket(); };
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

  return (
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <div className="brand"><Icon name="flower" size={24} style={{ color: '#db2777' }} /> Meetly</div>

      <nav className="nav">
        {navItems.map((item) => (
          <Fragment key={item.path}>
            <NavLink
              to={item.path}
              // "/" should only be active on the home page itself; a section with
              // children (User Privacy) highlights its child option when inside it.
              end={item.path === '/' || !!item.children}
              onClick={onNavigate}
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <span className="nav-icon"><Icon name={item.icon} size={18} /></span>
              {item.label}
              {item.path === '/pokes' && pokeCount > 0 && <span className="nav-badge">{pokeCount}</span>}
              {item.path === '/notifications' && unreadCount > 0 && <span className="nav-badge">{unreadCount}</span>}
              {item.path === '/chat' && chatCount > 0 && <span className="nav-badge">{chatCount}</span>}
              {item.path === '/privacy' && user?.ghostMode && (
                <span className="nav-ghost" title="Ghost Mode is on" aria-label="Ghost Mode is on"><Icon name="ghost" size={15} /></span>
              )}
            </NavLink>

            {item.children && (
              <div className="nav-children">
                {item.children.map((child) => (
                  <NavLink
                    key={child.path}
                    to={child.path}
                    end
                    onClick={onNavigate}
                    className={({ isActive }) => (isActive ? 'active' : '')}
                  >
                    <span className="nav-icon"><Icon name={child.icon} size={16} /></span>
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
      </nav>

      <div className="user-box">
        {user?.avatarUrl && <img className="avatar small-avatar" src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />}
        <div className="user-text">
          <strong>{user?.name}</strong>
          <div className="muted small">
            {user?.role}
            {user?.ghostMode ? <> · <Icon name="ghost" size={13} /> Ghost Mode</> : ''}
          </div>
        </div>
      </div>
      <button className="secondary" onClick={logout}>Log out</button>
    </aside>
  );
}
