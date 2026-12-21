import { GoogleLogin } from '@react-oauth/google';
import { CSSProperties, FormEvent, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { useAuth } from '../context/AuthContext';
import { blockedLoginInfo, errorMessage } from '../services/api';
import { requestBlockReview } from '../services/blockReviewsApi';

type BlockView = 'prompt' | 'form' | 'sent' | 'pending' | 'rejected';

const overlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(74, 4, 78, 0.45)',
  display: 'grid',
  placeItems: 'center',
  padding: 16,
  zIndex: 100,
};

const dialogStyle: CSSProperties = {
  width: 'min(430px, 100%)',
  background: '#ffffff',
  borderRadius: 20,
  border: '1px solid #fbcfe8',
  padding: 26,
  boxSizing: 'border-box',
  boxShadow: '0 24px 60px rgba(74, 4, 78, 0.25)',
  color: '#4a044e',
};

const primaryBtn: CSSProperties = {
  padding: '10px 16px',
  borderRadius: 10,
  border: 'none',
  background: '#db2777',
  color: '#ffffff',
  fontWeight: 700,
  fontSize: 14,
  cursor: 'pointer',
};

const secondaryBtn: CSSProperties = {
  padding: '10px 16px',
  borderRadius: 10,
  border: '1px solid #f9a8d4',
  background: '#ffffff',
  color: '#9d174d',
  fontWeight: 600,
  fontSize: 14,
  cursor: 'pointer',
};

const inputStyle: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '10px 12px',
  borderRadius: 10,
  border: '1px solid #f9a8d4',
  outline: 'none',
  fontSize: 14,
  color: '#4a044e',
  background: '#ffffff',
};

export default function Login() {
  const { user, loading, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [blockView, setBlockView] = useState<BlockView | null>(null);
  const [reviewEmail, setReviewEmail] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  if (!loading && user) return <Navigate to="/" replace />;

  const closeBlockDialog = () => {
    if (reviewBusy) return;
    setBlockView(null);
    setReviewError('');
  };

  const openReviewForm = () => {
    setReviewEmail('');
    setReviewError('');
    setBlockView('form');
  };

  const submitReview = async (e: FormEvent) => {
    e.preventDefault();
    const email = reviewEmail.trim();
    if (!email) {
      setReviewError('Please enter your email.');
      return;
    }
    setReviewBusy(true);
    setReviewError('');
    try {
      await requestBlockReview(email);
      setReviewEmail('');
      setBlockView('sent');
    } catch (err) {
      setReviewError(errorMessage(err, 'Could not submit your review request.'));
    } finally {
      setReviewBusy(false);
    }
  };

  const title =
    blockView === 'rejected'
      ? 'Review request rejected'
      : blockView === 'form'
        ? 'Review your block'
        : 'Account blocked';

  return (
    <>
      <div className="card center">
        <h1><Icon name="flower" size={28} style={{ color: '#db2777' }} /> Meetly</h1>
        <p className="muted">Find out who is free, and hang out!</p>
        <p>Sign in with your BRAC University Google account</p>

        <div className="google-btn">
          <GoogleLogin
            onSuccess={async (res) => {
              setError('');
              setBlockView(null);
              try {
                await loginWithGoogle(res.credential!);
                navigate('/');
              } catch (e) {
                const blocked = blockedLoginInfo(e);
                if (blocked) {
                  setError('');
                  setReviewError('');
                  setReviewEmail('');
                  setBlockView(blocked.reviewStatus === 'none' ? 'prompt' : blocked.reviewStatus);
                  return;
                }
                setError(errorMessage(e, 'Sign-in failed'));
              }
            }}
            onError={() => setError('Google sign-in was cancelled or failed')}
          />
        </div>

        {error && <p className="error">{error}</p>}
        <p className="muted small">Students: @g.bracu.ac.bd · Faculty: @bracu.ac.bd</p>
      </div>

      {blockView && (
        <div
          style={overlayStyle}
          role="dialog"
          aria-modal="true"
          aria-labelledby="block-dialog-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeBlockDialog();
          }}
        >
          <div style={dialogStyle}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: blockView === 'rejected' ? '#fee2e2' : '#fce7f3',
                display: 'grid',
                placeItems: 'center',
                fontSize: 22,
                marginBottom: 12,
              }}
            >
              {blockView === 'rejected' ? (
                <Icon name="ban" size={22} />
              ) : blockView === 'sent' ? (
                <Icon name="check-circle" size={22} />
              ) : blockView === 'pending' ? (
                <Icon name="hourglass" size={22} />
              ) : (
                <Icon name="lock" size={22} />
              )}
            </div>

            <h2 id="block-dialog-title" style={{ margin: '0 0 8px', color: '#831843', fontSize: 20 }}>
              {title}
            </h2>

            {blockView === 'prompt' && (
              <>
                <p style={{ margin: '0 0 6px', color: '#6b2153', fontSize: 14, lineHeight: 1.5 }}>
                  Sorry, you&apos;re blocked by admin.
                </p>
                <p style={{ margin: '0 0 20px', color: '#6b2153', fontSize: 14, lineHeight: 1.5 }}>
                  Do you want to review your block?
                </p>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button type="button" style={secondaryBtn} onClick={closeBlockDialog}>
                    No, close
                  </button>
                  <button type="button" style={primaryBtn} onClick={openReviewForm}>
                    Yes, review block
                  </button>
                </div>
              </>
            )}

            {blockView === 'form' && (
              <form onSubmit={submitReview}>
                <p style={{ margin: '0 0 14px', color: '#6b2153', fontSize: 14, lineHeight: 1.5 }}>
                  Enter the email linked to your blocked Meetly account. Your request will be sent
                  to the admins for review.
                </p>
                <label
                  htmlFor="block-review-email"
                  style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#9d174d', marginBottom: 6 }}
                >
                  Your email
                </label>
                <input
                  id="block-review-email"
                  type="email"
                  required
                  autoFocus
                  value={reviewEmail}
                  onChange={(e) => setReviewEmail(e.target.value)}
                  placeholder="you@g.bracu.ac.bd"
                  style={inputStyle}
                  disabled={reviewBusy}
                />
                {reviewError && (
                  <p style={{ margin: '8px 0 0', color: '#b91c1c', fontSize: 13 }}>{reviewError}</p>
                )}
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 18 }}>
                  <button
                    type="button"
                    style={secondaryBtn}
                    disabled={reviewBusy}
                    onClick={() => setBlockView('prompt')}
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    style={{ ...primaryBtn, opacity: reviewBusy ? 0.7 : 1, cursor: reviewBusy ? 'wait' : 'pointer' }}
                    disabled={reviewBusy}
                  >
                    {reviewBusy ? 'Submitting...' : 'Submit request'}
                  </button>
                </div>
              </form>
            )}

            {blockView === 'sent' && (
              <>
                <p style={{ margin: '0 0 20px', color: '#6b2153', fontSize: 14, lineHeight: 1.5 }}>
                  Your review request has been sent to the admins. Once your account is unblocked,
                  you can sign in again.
                </p>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="button" style={primaryBtn} onClick={closeBlockDialog}>
                    Got it
                  </button>
                </div>
              </>
            )}

            {blockView === 'pending' && (
              <>
                <p style={{ margin: '0 0 20px', color: '#6b2153', fontSize: 14, lineHeight: 1.5 }}>
                  Your block review request is already pending with the admins. Please wait for
                  their decision.
                </p>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="button" style={primaryBtn} onClick={closeBlockDialog}>
                    Close
                  </button>
                </div>
              </>
            )}

            {blockView === 'rejected' && (
              <>
                <p style={{ margin: '0 0 20px', color: '#6b2153', fontSize: 14, lineHeight: 1.5 }}>
                  Sorry, your review got rejected.
                </p>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button type="button" style={secondaryBtn} onClick={closeBlockDialog}>
                    Close
                  </button>
                  <button type="button" style={primaryBtn} onClick={openReviewForm}>
                    Submit a new review
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
