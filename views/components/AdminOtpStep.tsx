import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../controllers/client/context/AuthContext';
import { errorMessage } from '../../controllers/client/services/api';
import { OtpRequested, requestAdminOtp, verifyAdminOtp } from '../../controllers/client/services/adminAuthApi';

const pink = '#7c3aed';
const field = { width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #c4b5fd', fontSize: 18, textAlign: 'center' as const, boxSizing: 'border-box' as const };
const button = { padding: '10px 16px', borderRadius: 10, border: 'none', background: pink, color: '#ffffff', fontWeight: 600, cursor: 'pointer' };
const linkButton = { background: 'none', border: 'none', color: '#6d28d9', textDecoration: 'underline', cursor: 'pointer', fontSize: 13 };

// Shown on the admin sign-in page after Google sign-in: the admin asks for a code, gets an email, and types it here.
export default function AdminOtpStep() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const [sent, setSent] = useState<OtpRequested | null>(null);
  const [otp, setOtp] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function sendCode() {
    setBusy(true);
    setError('');
    try {
      setSent(await requestAdminOtp());
      setOtp('');
    } catch (e) {
      setError(errorMessage(e, 'Could not send the code'));
    }
    setBusy(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || otp.length !== 6) return;
    setBusy(true);
    setError('');
    try {
      const admin = await verifyAdminOtp(otp, secret.trim());
      setUser(admin);
      navigate('/admin/dashboard', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'That code did not work'));
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <p style={{ margin: 0, color: '#5b21b6', fontSize: 14 }}>
        Signed in as <strong>{user?.email}</strong>. For safety, admins confirm with a code sent by email.
      </p>

      {!sent && (
        <button type="button" style={button} disabled={busy} onClick={sendCode}>
          {busy ? 'Sending…' : 'Email me a code'}
        </button>
      )}

      {sent && (
        <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
          <p style={{ margin: 0, color: '#5b21b6', fontSize: 13 }}>
            We sent a 6-digit code to <strong>{sent.sentTo}</strong>. It works for {sent.expiresInMinutes} minutes.
          </p>
          <input
            aria-label="6-digit code"
            style={{ ...field, letterSpacing: 8 }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
            placeholder="123456"
            autoFocus
          />
          {sent.codeRequired && (
            <input
              aria-label="Admin secret code"
              type="password"
              style={{ ...field, fontSize: 15 }}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="Admin secret code"
              autoComplete="off"
            />
          )}
          <button type="submit" style={button} disabled={busy || otp.length !== 6}>
            {busy ? 'Checking…' : 'Open the admin panel'}
          </button>
          <button type="button" style={linkButton} disabled={busy} onClick={sendCode}>Send a new code</button>
        </form>
      )}

      {error && <p style={{ margin: 0, color: '#be123c', fontSize: 13 }}>{error}</p>}

      <button type="button" style={linkButton} onClick={() => logout()}>Sign out & switch account</button>
    </div>
  );
}
