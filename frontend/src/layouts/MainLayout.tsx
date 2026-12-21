import { useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Flower2, Menu } from 'lucide-react';
import Sidebar from '../components/Sidebar';

// The frame around every page after login: menu on the side, page content in the middle.
export default function MainLayout() {
  const [menuOpen, setMenuOpen] = useState(false); // phone menu open or closed

  return (
    <div className="shell">
      {/* Top bar: only visible on phones */}
      <header className="topbar">
        <button type="button" className="icon-btn" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
          <Menu size={22} />
        </button>
        <Link to="/" className="brand">
          <span className="brand-mark"><Flower2 size={18} strokeWidth={2.2} /></span>
          Meetly
        </Link>
      </header>

      <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
      {menuOpen && <div className="backdrop" onClick={() => setMenuOpen(false)} />}

      <main className="content">
        {/* <Outlet /> is where the current page appears */}
        <Outlet />
      </main>
    </div>
  );
}
