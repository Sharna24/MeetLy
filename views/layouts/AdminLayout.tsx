import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Award,
  Bell,
  ClipboardList,
  Flag,
  House,
  LayoutDashboard,
  LockOpen,
  LogOut,
  Megaphone,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  UserRound,
  Users,
} from 'lucide-react';
import { useAuth } from '../../controllers/client/context/AuthContext';
import AdminNotificationBell from '../components/AdminNotificationBell';

const adminNav = [
  { path: '/admin/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { path: '/admin/profile', icon: UserRound, label: 'Admin Profile' },
  { path: '/admin/users', icon: Users, label: 'All Users' },
  { path: '/admin/badges', icon: Award, label: 'Top Users & Badges' },
  { path: '/admin/reports', icon: Flag, label: 'All Reports' },
  { path: '/admin/block-reviews', icon: LockOpen, label: 'Block Reviews' },
  { path: '/admin/tasks', icon: ClipboardList, label: 'Tasks' },
  { path: '/admin/notifications', icon: Bell, label: 'Notifications' },
  { path: '/admin/notices', icon: Megaphone, label: 'Noticeboard' },
];

export default function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login');
  };

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar ${sidebarOpen ? '' : 'collapsed'}`} aria-label="Admin menu">
        <div>
          <div className="admin-top">
            {sidebarOpen && (
              <span className="admin-brand">
                <span className="brand-mark"><ShieldCheck size={18} /></span>
                Admin
              </span>
            )}
            <button
              type="button"
              className="icon-btn admin-toggle"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              aria-expanded={sidebarOpen}
            >
              {sidebarOpen ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}
            </button>
          </div>

          <nav className="admin-nav">
            {adminNav.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                title={item.label}
                aria-label={sidebarOpen ? undefined : item.label}
                className={({ isActive }) => (isActive ? 'active' : '')}
              >
                <item.icon size={19} />
                {sidebarOpen && <span>{item.label}</span>}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="admin-foot">
          <nav className="admin-nav">
            <NavLink
              to="/"
              title="Open User App"
              aria-label={sidebarOpen ? undefined : 'Open User App'}
            >
              <House size={19} />
              {sidebarOpen && <span>Open User App</span>}
            </NavLink>
          </nav>
          {sidebarOpen && user && (
            <div className="admin-user">
              <strong>{user.name || 'Admin'}</strong>
              <span>{user.email}</span>
            </div>
          )}
          <button
            type="button"
            className="admin-logout"
            onClick={handleLogout}
            title="Log out"
            aria-label={sidebarOpen ? undefined : 'Log out'}
          >
            <LogOut size={17} />
            {sidebarOpen && 'Log out'}
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <div className="admin-header">
          <h2>Welcome, Admin {user?.name || 'Admin'}</h2>
          <AdminNotificationBell />
        </div>
        <Outlet />
      </main>
    </div>
  );
}
