import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon';
import PersonCard from '../components/PersonCard';
import { errorMessage } from '../services/api';
import { acceptRequest, getFriends, removeRequest, searchPeople, sendRequest, unfriend } from '../services/friendsApi';
import { createUserReport } from '../services/reportsApi';
import { FriendsOverview, SearchResult } from '../types/friends';
import { REPORT_CATEGORIES, ReportCategory } from '../types/reports';

interface UserReportTarget {
  userId: string;
  name: string;
}

export default function Friends() {
  const [data, setData] = useState<FriendsOverview | null>(null);
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState(''); // the text that produced the results below
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null); // friendship id waiting for "Sure?"
  const [reportTarget, setReportTarget] = useState<UserReportTarget | null>(null);
  const [reportCategory, setReportCategory] = useState<ReportCategory | ''>('');
  const [reportNote, setReportNote] = useState('');
  const [reportError, setReportError] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getFriends());
    } catch (e) {
      setError(errorMessage(e, 'Could not load your friends'));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function runSearch(text: string) {
    try {
      setResults(await searchPeople(text));
      setSearched(text);
      setError('');
    } catch (e) {
      setResults(null);
      setError(errorMessage(e, 'Search failed'));
    }
  }

  async function onSearch(e: FormEvent) {
    e.preventDefault();
    const text = query.trim();
    if (text.length < 2) return setError('Type at least 2 letters to search');
    setBusy(true);
    await runSearch(text);
    setBusy(false);
  }

  // Run an action (add, accept, decline...), then refresh the lists and the search results.
  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
      await load();
      if (results) await runSearch(searched);
    } catch (e) {
      setError(errorMessage(e, 'That did not work'));
      await load();
    } finally {
      setConfirming(null);
      setBusy(false);
    }
  }

  function openReportUser(userId: string, name: string) {
    setError('');
    setNotice('');
    setReportTarget({ userId, name });
    setReportCategory('');
    setReportNote('');
    setReportError('');
    setReportBusy(false);
  }

  const closeReportModal = useCallback(() => {
    if (reportBusy) return;
    setReportTarget(null);
    setReportError('');
  }, [reportBusy]);

  useEffect(() => {
    if (!reportTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeReportModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reportTarget, closeReportModal]);

  async function submitReportUser(e: FormEvent) {
    e.preventDefault();
    if (!reportTarget || reportBusy) return;
    if (!reportCategory) {
      setReportError('Please choose a category.');
      return;
    }
    const note = reportNote.trim();
    if (!note) {
      setReportError('Please describe what happened.');
      return;
    }
    if (note.length > 500) {
      setReportError('Details must be 500 characters or less.');
      return;
    }
    setReportBusy(true);
    setReportError('');
    try {
      await createUserReport({ reportedUserId: reportTarget.userId, category: reportCategory, note });
      const reportedName = reportTarget.name;
      setReportTarget(null);
      setReportCategory('');
      setReportNote('');
      setError('');
      setNotice(`Report submitted for ${reportedName}. An admin will review it.`);
    } catch (err) {
      setReportError(errorMessage(err, 'Could not submit report'));
    } finally {
      setReportBusy(false);
    }
  }

  if (!data) return error ? <p className="error">{error}</p> : <p className="center muted">Loading your friends…</p>;

  return (
    <div>
      <div className="page-head">
        <h1>Friends <span className="badge">{data.friends.length}</span></h1>
      </div>

      {notice && (
        <p className="success-note" role="status">
          <Icon name="check-circle" size={16} /> {notice}
        </p>
      )}
      {error && <p className="error">{error}</p>}

      <div className="panel">
        <h2>Find people</h2>
        <form className="search-row" onSubmit={onSearch}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or BRACU email"
            maxLength={60}
          />
          <button disabled={busy}>Search</button>
        </form>

        {results && results.length === 0 && <p className="muted">Nobody found for "{searched}".</p>}
        {results && results.length > 0 && (
          <div className="people">
            {results.map((p) => (
              <PersonCard key={p.id} person={p}>
                {p.relation === 'none' && <button disabled={busy} onClick={() => act(() => sendRequest(p.id))}>Add friend</button>}
                {p.relation === 'friends' && <span className="badge"><Icon name="check" size={13} /> Friends</span>}
                {p.relation === 'request_sent' && (
                  <>
                    <span className="muted small">Request sent</span>
                    <button className="secondary" disabled={busy} onClick={() => act(() => removeRequest(p.linkId!))}>Cancel</button>
                  </>
                )}
                {p.relation === 'request_received' && (
                  <>
                    <button disabled={busy} onClick={() => act(() => acceptRequest(p.linkId!))}>Accept</button>
                    <button className="secondary" disabled={busy} onClick={() => act(() => removeRequest(p.linkId!))}>Decline</button>
                  </>
                )}
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => openReportUser(p.id, p.name || p.email)}
                >
                  Report
                </button>
              </PersonCard>
            ))}
          </div>
        )}
      </div>

      {data.incoming.length > 0 && (
        <div className="panel">
          <h2>Requests for you <span className="badge">{data.incoming.length}</span></h2>
          <div className="people">
            {data.incoming.map((r) => (
              <PersonCard key={r.id} person={r.user}>
                <button disabled={busy} onClick={() => act(() => acceptRequest(r.id))}>Accept</button>
                <button className="secondary" disabled={busy} onClick={() => act(() => removeRequest(r.id))}>Decline</button>
              </PersonCard>
            ))}
          </div>
        </div>
      )}

      {data.outgoing.length > 0 && (
        <div className="panel">
          <h2>Requests you sent</h2>
          <div className="people">
            {data.outgoing.map((r) => (
              <PersonCard key={r.id} person={r.user} note="waiting for an answer">
                <button className="secondary" disabled={busy} onClick={() => act(() => removeRequest(r.id))}>Cancel</button>
              </PersonCard>
            ))}
          </div>
        </div>
      )}

      <div className="panel">
        <h2>Your friends</h2>
        {data.friends.length === 0 ? (
          <div className="center">
            <div className="big-emoji"><Icon name="users" size={44} /></div>
            <p className="muted">No friends yet. Search for a classmate above and press <strong>Add friend</strong>.</p>
          </div>
        ) : (
          <div className="people">
            {data.friends.map((f) => (
              <PersonCard
                key={f.friendshipId}
                person={f.user}
                note={f.since ? `friends since ${new Date(f.since).toLocaleDateString()}` : undefined}
              >
                {confirming === f.friendshipId ? (
                  <>
                    <button className="danger" disabled={busy} onClick={() => act(() => unfriend(f.friendshipId))}>Yes, unfriend</button>
                    <button className="secondary" onClick={() => setConfirming(null)}>Keep</button>
                  </>
                ) : (
                  <>
                    {f.user.ghostMode ? (
                      <button
                        className="secondary"
                        disabled
                        title="This friend is in Ghost Mode, so they can't receive pokes right now"
                      >
                        <Icon name="mail" size={15} /> Poke
                      </button>
                    ) : (
                      <Link to={`/pokes?friend=${f.user.id}`}><button disabled={busy}><Icon name="mail" size={15} /> Poke</button></Link>
                    )}
                    <Link to={`/chat?friend=${f.user.id}`}><button className="secondary" disabled={busy}><Icon name="comment" size={15} /> Message</button></Link>
                    <Link to={`/friends/${f.user.id}/routine`}><button className="secondary" disabled={busy}><Icon name="calendar" size={15} /> Routine</button></Link>
                    <button className="secondary" onClick={() => setConfirming(f.friendshipId)}>Unfriend</button>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => openReportUser(f.user.id, f.user.name || f.user.email)}
                    >
                      Report
                    </button>
                  </>
                )}
              </PersonCard>
            ))}
          </div>
        )}
      </div>

      {reportTarget && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeReportModal();
          }}
        >
          <div className="modal report-modal" role="dialog" aria-modal="true" aria-labelledby="report-user-modal-title">
            <div className="modal-head">
              <div>
                <h2 id="report-user-modal-title">Report user</h2>
                <p className="muted small" style={{ margin: 0 }}>
                  Reporting <strong>{reportTarget.name}</strong>
                </p>
              </div>
              <button
                type="button"
                className="modal-x"
                aria-label="Close report popup"
                onClick={closeReportModal}
                disabled={reportBusy}
              >
                <Icon name="x" size={18} />
              </button>
            </div>

            <form onSubmit={submitReportUser} noValidate>
              <fieldset className="report-fieldset">
                <legend>
                  Category <span className="req">*</span>
                </legend>
                <div className="report-cats" role="radiogroup" aria-label="Report category">
                  {REPORT_CATEGORIES.map((c) => (
                    <label key={c} className={`report-cat ${reportCategory === c ? 'on' : ''}`}>
                      <input
                        type="radio"
                        name="user-report-category"
                        value={c}
                        checked={reportCategory === c}
                        disabled={reportBusy}
                        onChange={() => {
                          setReportCategory(c);
                          setReportError('');
                        }}
                      />
                      <span>{c}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <label className="report-reason-label" htmlFor="user-report-note">
                What happened? <span className="req">*</span>
                <textarea
                  id="user-report-note"
                  value={reportNote}
                  rows={3}
                  maxLength={500}
                  disabled={reportBusy}
                  required
                  placeholder="Describe what happened so admins can review it…"
                  onChange={(e) => {
                    setReportNote(e.target.value);
                    if (reportError) setReportError('');
                  }}
                />
              </label>
              <div className="report-count muted small">{reportNote.length} / 500</div>

              <p className="report-consent">
                <Icon name="lock" size={14} /> Your report will be sent to the admins for review.
              </p>

              {reportError && (
                <p className="error" role="alert">
                  {reportError}
                </p>
              )}

              <div className="modal-actions">
                <button type="button" className="secondary" onClick={closeReportModal} disabled={reportBusy}>
                  Cancel
                </button>
                <button type="submit" disabled={reportBusy}>
                  {reportBusy ? 'Submitting…' : 'Submit report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
