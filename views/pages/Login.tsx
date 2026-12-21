import { GoogleLogin } from '@react-oauth/google';
import { FormEvent, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Ban, BookUser, CalendarDays, CircleCheck, Flower2, GraduationCap, HandHeart, Hourglass, Lock, ShieldCheck, UserRound, Users, X } from 'lucide-react';
import { useAuth } from '../../controllers/client/context/AuthContext';
import { blockedLoginInfo, errorMessage } from '../../controllers/client/services/api';
import { requestBlockReview } from '../../controllers/client/services/blockReviewsApi';

type BlockView = 'prompt' | 'form' | 'sent' | 'pending' | 'rejected';

export default function Login() {
  const { user, loading, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [blockView, setBlockView] = useState<BlockView | null>(null);
  const [reviewEmail, setReviewEmail] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [showRolePicker, setShowRolePicker] = useState(false);

  if (!loading && user && !showRolePicker) return <Navigate to="/" replace />;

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

  const icon =
    blockView === 'rejected' ? { el: <Ban size={24} />, tone: 'red' }
      : blockView === 'sent' ? { el: <CircleCheck size={24} />, tone: 'green' }
        : blockView === 'pending' ? { el: <Hourglass size={24} />, tone: 'amber' }
          : { el: <Lock size={24} />, tone: 'pink' };

  return (
    <>
      <div className="card center auth-card">
        <div className="brand-mark lg auth-logo"><Flower2 size={30} strokeWidth={2.1} /></div>
        <h1>Meetly</h1>
        <p className="muted auth-tagline">Find out who is free, and hang out!</p>

        <ul className="auth-features">
          <li><span className="feature-icon"><CalendarDays size={18} /></span> Import your class routine in one step</li>
          <li><span className="feature-icon"><Users size={18} /></span> See which friends are free right now</li>
          <li><span className="feature-icon"><HandHeart size={18} /></span> Poke a friend to plan a hangout</li>
        </ul>

        <div className="auth-divider" />
        <p className="auth-signin">Sign in with your BRAC University Google account</p>

        <div className="google-btn">
          <GoogleLogin
            onSuccess={async (res) => {
              setError('');
              setBlockView(null);
              try {
                const loggedIn = await loginWithGoogle(res.credential!);
                if (loggedIn.role === 'admin') {
                  setShowRolePicker(true);
                  return;
                }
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
        <p className="auth-domains">
          <span><GraduationCap size={14} /> Students: @g.bracu.ac.bd</span>
          <span><BookUser size={14} /> Faculty: @bracu.ac.bd</span>
        </p>
      </div>

      {showRolePicker && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) navigate('/', { replace: true });
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="role-picker-title">
            <div className="modal-head">
              <div className="modal-icon tone-violet"><ShieldCheck size={24} /></div>
              <button
                type="button"
                className="modal-x"
                aria-label="Continue as User"
                onClick={() => navigate('/', { replace: true })}
              >
                <X size={18} />
              </button>
            </div>

            <h2 id="role-picker-title">Where would you like to go?</h2>
            <p className="muted">
              Your account has admin access. Choose whether to open the Admin Dashboard or the regular User App.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => navigate('/', { replace: true })}
              >
                <UserRound size={16} /> User App
              </button>
              <button
                type="button"
                onClick={() => navigate('/admin/dashboard', { replace: true })}
              >
                <ShieldCheck size={16} /> Admin Dashboard
              </button>
            </div>
          </div>
        </div>
      )}

      {blockView && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeBlockDialog();
          }}
        >
          <div className="modal block-dialog" role="dialog" aria-modal="true" aria-labelledby="block-dialog-title">
            <div className="modal-head">
              <div className={`modal-icon tone-${icon.tone}`}>{icon.el}</div>
              <button type="button" className="modal-x" aria-label="Close" onClick={closeBlockDialog} disabled={reviewBusy}>
                <X size={18} />
              </button>
            </div>

            <h2 id="block-dialog-title">{title}</h2>

            {blockView === 'prompt' && (
              <>
                <p className="muted">Sorry, you&apos;re blocked by admin.</p>
                <p className="muted">Do you want to review your block?</p>
                <div className="modal-actions">
                  <button type="button" className="secondary" onClick={closeBlockDialog}>
                    No, close
                  </button>
                  <button type="button" onClick={openReviewForm}>
                    Yes, review block
                  </button>
                </div>
              </>
            )}

            {blockView === 'form' && (
              <form onSubmit={submitReview}>
                <p className="muted">
                  Enter the email linked to your blocked Meetly account. Your request will be sent
                  to the admins for review.
                </p>
                <label htmlFor="block-review-email">
                  Your email
                  <input
                    id="block-review-email"
                    type="email"
                    required
                    autoFocus
                    value={reviewEmail}
                    onChange={(e) => setReviewEmail(e.target.value)}
                    placeholder="you@g.bracu.ac.bd"
                    disabled={reviewBusy}
                  />
                </label>
                {reviewError && <p className="error" role="alert">{reviewError}</p>}
                <div className="modal-actions">
                  <button
                    type="button"
                    className="secondary"
                    disabled={reviewBusy}
                    onClick={() => setBlockView('prompt')}
                  >
                    Back
                  </button>
                  <button type="submit" disabled={reviewBusy}>
                    {reviewBusy ? 'Submitting…' : 'Submit request'}
                  </button>
                </div>
              </form>
            )}

            {blockView === 'sent' && (
              <>
                <p className="muted">
                  Your review request has been sent to the admins. Once your account is unblocked,
                  you can sign in again.
                </p>
                <div className="modal-actions">
                  <button type="button" onClick={closeBlockDialog}>
                    Got it
                  </button>
                </div>
              </>
            )}

            {blockView === 'pending' && (
              <>
                <p className="muted">
                  Your block review request is already pending with the admins. Please wait for
                  their decision.
                </p>
                <div className="modal-actions">
                  <button type="button" onClick={closeBlockDialog}>
                    Close
                  </button>
                </div>
              </>
            )}

            {blockView === 'rejected' && (
              <>
                <p className="muted">Sorry, your review got rejected.</p>
                <div className="modal-actions">
                  <button type="button" className="secondary" onClick={closeBlockDialog}>
                    Close
                  </button>
                  <button type="button" onClick={openReviewForm}>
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
