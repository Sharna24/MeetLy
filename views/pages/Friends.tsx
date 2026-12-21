import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Check, Flag, HandHeart, MessageCircle, Search, UserMinus, UserPlus, Users, X } from 'lucide-react';
import BlockPromptModal from '../components/BlockPromptModal';
import PersonCard from '../components/PersonCard';
import UserReportModal from '../components/UserReportModal';
import { errorMessage } from '../../controllers/client/services/api';
import { acceptRequest, getFriends, removeRequest, searchPeople, sendRequest, unfriend } from '../../controllers/client/services/friendsApi';
import { FriendsOverview, SearchResult } from '../../models/types/friends';

export default function Friends() {
  const [data, setData] = useState<FriendsOverview | null>(null);
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState(''); // the text that produced the results below
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null); // friendship id waiting for "Sure?"
  const [reporting, setReporting] = useState<{ id: string; name: string } | null>(null); // the Report popup
  const [blockAsk, setBlockAsk] = useState<{ id: string; name: string } | null>(null); // "Also block?" after a report
  const [notice, setNotice] = useState('');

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

  // After a report is sent, offer to block the same person (like reports from Chat and Pokes).
  function reported() {
    setBlockAsk(reporting);
    setReporting(null);
    setNotice('Report submitted. An admin will review it.');
  }

  if (!data) return error ? <p className="error">{error}</p> : <p className="center muted">Loading your friends…</p>;

  const report = (id: string, name: string) => {
    setNotice('');
    setReporting({ id, name });
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Friends {data.friends.length > 0 && <span className="badge">{data.friends.length}</span>}</h1>
          <p className="page-sub">Find classmates, answer requests and keep in touch.</p>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {notice && <p className="success-note" role="status">{notice}</p>}

      <div className="panel">
        <h2><UserPlus size={18} /> Find people</h2>
        <form className="search-row" onSubmit={onSearch} role="search">
          <div className="search-field">
            <Search size={17} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name or BRACU email"
              aria-label="Search by name or BRACU email"
              maxLength={60}
            />
          </div>
          <button disabled={busy}>Search</button>
        </form>

        {results && results.length === 0 && <p className="muted">Nobody found for "{searched}".</p>}
        {results && results.length > 0 && (
          <div className="people">
            {results.map((p) => (
              <PersonCard key={p.id} person={p}>
                {p.relation === 'none' && (
                  <button disabled={busy} onClick={() => act(() => sendRequest(p.id))}><UserPlus size={16} /> Add friend</button>
                )}
                {p.relation === 'friends' && <span className="badge green"><Check size={13} /> Friends</span>}
                {p.relation === 'request_sent' && (
                  <>
                    <span className="person-status">Request sent</span>
                    <button className="secondary" disabled={busy} onClick={() => act(() => removeRequest(p.linkId!))}>Cancel</button>
                  </>
                )}
                {p.relation === 'request_received' && (
                  <>
                    <button disabled={busy} onClick={() => act(() => acceptRequest(p.linkId!))}><Check size={16} /> Accept</button>
                    <button className="secondary" disabled={busy} onClick={() => act(() => removeRequest(p.linkId!))}>Decline</button>
                  </>
                )}
                <button
                  className="icon-btn"
                  disabled={busy}
                  title="Report"
                  aria-label={`Report ${p.name || p.email}`}
                  onClick={() => report(p.id, p.name || p.email)}
                >
                  <Flag size={17} />
                </button>
              </PersonCard>
            ))}
          </div>
        )}
      </div>

      {data.incoming.length > 0 && (
        <div className="panel">
          <h2>Requests for you <span className="badge pink">{data.incoming.length}</span></h2>
          <div className="people">
            {data.incoming.map((r) => (
              <PersonCard key={r.id} person={r.user}>
                <button disabled={busy} onClick={() => act(() => acceptRequest(r.id))}><Check size={16} /> Accept</button>
                <button className="secondary" disabled={busy} onClick={() => act(() => removeRequest(r.id))}><X size={16} /> Decline</button>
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
                <button className="secondary" disabled={busy} onClick={() => act(() => removeRequest(r.id))}>Cancel request</button>
              </PersonCard>
            ))}
          </div>
        </div>
      )}

      <div className="panel">
        <h2><Users size={18} /> Your friends</h2>
        {data.friends.length === 0 ? (
          <div className="center empty-state">
            <div className="empty-icon"><Users /></div>
            <p className="muted">No friends yet. Search for a classmate above and press <strong>Add friend</strong>.</p>
          </div>
        ) : (
          <div className="people">
            {data.friends.map((f) => {
              const name = f.user.name || f.user.email;
              return (
                <PersonCard
                  key={f.friendshipId}
                  person={f.user}
                  note={f.since ? `friends since ${new Date(f.since).toLocaleDateString()}` : undefined}
                >
                  {confirming === f.friendshipId ? (
                    <>
                      <span className="person-status">Unfriend {name}?</span>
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
                          <HandHeart size={16} /> Poke
                        </button>
                      ) : (
                        <Link to={`/pokes?friend=${f.user.id}`} className="btn"><HandHeart size={16} /> Poke</Link>
                      )}
                      <Link to={`/chat?friend=${f.user.id}`} className="btn secondary"><MessageCircle size={16} /> Message</Link>
                      <Link to={`/friends/${f.user.id}/routine`} className="btn secondary"><CalendarDays size={16} /> Routine</Link>
                      <button
                        className="icon-btn"
                        title="Unfriend"
                        aria-label={`Unfriend ${name}`}
                        onClick={() => setConfirming(f.friendshipId)}
                      >
                        <UserMinus size={17} />
                      </button>
                      <button
                        className="icon-btn"
                        disabled={busy}
                        title="Report"
                        aria-label={`Report ${name}`}
                        onClick={() => report(f.user.id, name)}
                      >
                        <Flag size={17} />
                      </button>
                    </>
                  )}
                </PersonCard>
              );
            })}
          </div>
        )}
      </div>

      {reporting && <UserReportModal user={reporting} onClose={() => setReporting(null)} onSubmitted={reported} />}
      {blockAsk && (
        <BlockPromptModal
          username={blockAsk.name}
          userId={blockAsk.id}
          onClose={() => setBlockAsk(null)}
          onBlocked={() => {
            setBlockAsk(null);
            setNotice('User blocked. You can unblock them anytime in User Privacy › Blocked users.');
            load();
            if (results) runSearch(searched);
          }}
        />
      )}
    </div>
  );
}
