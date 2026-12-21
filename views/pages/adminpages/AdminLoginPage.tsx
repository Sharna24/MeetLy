import { GoogleLogin } from '@react-oauth/google';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../controllers/client/context/AuthContext';
import { errorMessage } from '../../../controllers/client/services/api';
import AdminOtpStep from '../../components/AdminOtpStep';

export default function AdminLoginPage() {
  const { user, loading, loginWithGoogle, logout } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');

  if (!loading && user?.role === 'admin' && user.adminVerified) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #f5f3ff 0%, #ede9fe 100%)',
        padding: 20,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: '#ffffff',
          border: '1px solid #ddd6fe',
          borderRadius: 20,
          padding: 32,
          textAlign: 'center',
          boxShadow: '0 10px 30px rgba(124, 58, 237, 0.08)',
        }}
      >
        <div
          style={{
            display: 'inline-block',
            padding: '4px 12px',
            borderRadius: 999,
            background: '#ede9fe',
            color: '#6d28d9',
            fontSize: 12,
            fontWeight: 700,
            marginBottom: 12,
          }}
        >
          ADMIN PORTAL
        </div>
        <h1 style={{ margin: '0 0 6px', color: '#4c1d95', fontSize: 28 }}>Meetly Admin</h1>
        <p style={{ margin: '0 0 24px', color: '#5b21b6', fontSize: 14 }}>
          Sign in with your authorized admin account
        </p>

        {user && user.role === 'admin' && !user.adminVerified ? (
          <AdminOtpStep />
        ) : user && user.role !== 'admin' ? (
          <div style={{ display: 'grid', gap: 12 }}>
            <p style={{ margin: 0, color: '#be123c', fontSize: 14 }}>
              Signed in as <strong>{user.email}</strong> (not an admin).
            </p>
            <button
              type="button"
              onClick={async () => {
                await logout();
                setError('');
              }}
              style={{
                padding: '10px 16px',
                borderRadius: 10,
                border: 'none',
                background: '#7c3aed',
                color: '#ffffff',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Sign out & switch account
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <GoogleLogin
              onSuccess={async (res) => {
                setError('');
                try {
                  const loggedIn = await loginWithGoogle(res.credential!);
                  if (loggedIn.role !== 'admin') {
                    setError('This Google account is not an admin account.');
                    return;
                  }
                  if (!loggedIn.adminVerified) return; // the page now asks for the emailed code
                  navigate('/admin/dashboard', { replace: true });
                } catch (e) {
                  setError(errorMessage(e, 'Admin sign-in failed'));
                }
              }}
              onError={() => setError('Google sign-in was cancelled or failed')}
            />
          </div>
        )}

        {error && (
          <p style={{ marginTop: 16, color: '#be123c', fontSize: 13 }}>{error}</p>
        )}
      </div>
    </div>
  );
}