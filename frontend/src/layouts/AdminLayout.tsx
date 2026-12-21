import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AdminNotificationBell from '../components/AdminNotificationBell';
import Icon, { IconName } from '../components/Icon';

export default function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login');
  };

  const adminNav: { path: string; icon: IconName; label: string }[] = [
    { path: '/admin/profile', icon: 'user', label: 'Admin Profile' },
    { path: '/admin/users', icon: 'users', label: 'All Users' },
    { path: '/admin/reports', icon: 'flag', label: 'All Reports' },
    { path: '/admin/block-reviews', icon: 'unlock', label: 'Block Reviews' },
    { path: '/admin/tasks', icon: 'clipboard', label: 'Tasks' },
    { path: '/admin/notices', icon: 'megaphone', label: 'Noticeboard' },
  ];

  return (
    <div
      className="shell admin-shell"
      style={{
        display: 'flex',
        minHeight: '100vh',
        background: '#fdf2f8', // soft blush pink page background
        color: '#4a044e',
      }}
    >
      <aside
        className="sidebar admin-sidebar"
        style={{
          width: sidebarOpen ? 240 : 72,
          transition: 'width 0.2s ease',
          position: 'sticky',
          top: 0,
          height: '100vh',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 16,
          background: '#fff5f7',
          borderRight: '1px solid #fbcfe8',
          boxSizing: 'border-box',
        }}
      >
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: sidebarOpen ? 'space-between' : 'center',
              marginBottom: 24,
            }}
          >
            {sidebarOpen && (
              <div
                style={{
                  fontWeight: 700,
                  fontSize: 18,
                  color: '#be185d',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Icon name="shield" size={18} /> Admin
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid #f9a8d4',
                background: '#fce7f3',
                color: '#be185d',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              <Icon name={sidebarOpen ? 'chevron-left' : 'menu'} size={18} />
            </button>
          </div>

          <nav style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {adminNav.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                title={item.label}
                style={({ isActive }) => ({
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: sidebarOpen ? 'flex-start' : 'center',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 10,
                  textDecoration: 'none',
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? '#be185d' : '#831843',
                  background: isActive ? '#fce7f3' : 'transparent',
                  border: isActive ? '1px solid #f9a8d4' : '1px solid transparent',
                })}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Icon name={item.icon} size={18} />
                  {sidebarOpen && <span>{item.label}</span>}
                </span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div
          style={{
            borderTop: '1px solid #fbcfe8',
            paddingTop: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {sidebarOpen && user && (
            <div style={{ fontSize: 13 }}>
              <strong style={{ color: '#9d174d' }}>{user.name || 'Admin'}</strong>
              <div style={{ color: '#be185d', opacity: 0.75, fontSize: 12 }}>
                {user.email}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: 8,
              border: 'none',
              background: '#db2777',
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {sidebarOpen ? (
              'Log out'
            ) : (
              <Icon name="log-out" size={18} title="Log out" />
            )}
          </button>
        </div>
      </aside>

      <main className="admin-main" style={{ flex: 1, padding: 24, overflowX: 'auto', minWidth: 0 }}>
        <div
          className="admin-header"
          style={{
            marginBottom: 20,
            paddingBottom: 12,
            borderBottom: '1px solid #fbcfe8',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <h2 style={{ margin: 0, color: '#9d174d', fontSize: 'clamp(18px, 3vw, 24px)' }}>
            Welcome, Admin {user?.name || 'Admin'}
          </h2>
          <AdminNotificationBell />
        </div>
        <Outlet />
      </main>
    </div>
  );
}