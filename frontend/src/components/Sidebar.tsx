import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getPokeCount, POKES_CHANGED } from '../services/pokesApi';
import { navItems } from '../routes/navItems';

interface Props {
  open: boolean;          // is the menu open? (only matters on phones)
  onNavigate: () => void; // called when a link is clicked, so the phone menu can close
}

export default function Sidebar({ open, onNavigate }: Props) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [pokeCount, setPokeCount] = useState(0); // pokes waiting for my answer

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
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}   // "/" should only be active on the home page itself
            onClick={onNavigate}
            className={({ isActive }) => (isActive ? 'active' : '')}
          >
            <span className="nav-icon">{item.icon}</span>
            {item.label}
            {item.path === '/pokes' && pokeCount > 0 && <span className="nav-badge">{pokeCount}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="user-box">
        {user?.avatarUrl && <img className="avatar small-avatar" src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />}
        <div className="user-text">
          <strong>{user?.name}</strong>
          <div className="muted small">{user?.role}</div>
        </div>
      </div>
      <button className="secondary" onClick={logout}>Log out</button>
    </aside>
  );
}
