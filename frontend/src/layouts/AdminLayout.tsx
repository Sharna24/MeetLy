import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login');
  };

  const adminNav = [
    { path: '/admin/profile', icon: '👤', label: 'Admin Profile' },
    { path: '/admin/users', icon: '👥', label: 'All Users' },
    { path: '/admin/reports', icon: '🚩', label: 'All Reports' },
    { path: '/admin/notices', icon: '📢', label: 'Noticeboard' },
  ];

  return (
    <div
      className="shell"
      style={{
        display: 'flex',
        minHeight: '100vh',
        background: '#fdf2f8', // soft blush pink page background
        color: '#4a044e',
      }}
    >
      <aside
        className="sidebar"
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
                🛡️ Admin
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
              {sidebarOpen ? '◀' : '☰'}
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
                <span>{item.icon}</span>
                {sidebarOpen && <span>{item.label}</span>}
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
            {sidebarOpen ? 'Log out' : '🚪'}
          </button>
        </div>
      </aside>

      <main style={{ flex: 1, padding: 24, overflowX: 'auto' }}>
        <div
          style={{
            marginBottom: 20,
            paddingBottom: 12,
            borderBottom: '1px solid #fbcfe8',
          }}
        >
          <h2 style={{ margin: 0, color: '#9d174d' }}>
            Welcome, Admin {user?.name || 'Admin'}
          </h2>
        </div>
        <Outlet />
      </main>
    </div>
  );
}