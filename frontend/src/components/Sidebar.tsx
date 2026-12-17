import { Fragment, useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getPokeCount, POKES_CHANGED } from '../services/pokesApi';
import { getUnreadCount, NOTIFICATIONS_CHANGED } from '../services/notificationsApi';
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
      <div className="brand">🌸 Meetly</div>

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
              <span className="nav-icon">{item.icon}</span>
              {item.label}
              {item.path === '/pokes' && pokeCount > 0 && <span className="nav-badge">{pokeCount}</span>}
              {item.path === '/notifications' && unreadCount > 0 && <span className="nav-badge">{unreadCount}</span>}
              {item.path === '/privacy' && user?.ghostMode && (
                <span className="nav-ghost" title="Ghost Mode is on" aria-label="Ghost Mode is on">👻</span>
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
                    <span className="nav-icon">{child.icon}</span>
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
          <div className="muted small">{user?.role}{user?.ghostMode ? ' · 👻 Ghost Mode' : ''}</div>
        </div>
      </div>
      <button className="secondary" onClick={logout}>Log out</button>
    </aside>
  );
}
