import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PersonCard from '../components/PersonCard';
import { errorMessage } from '../services/api';
import { acceptRequest, getFriends, removeRequest, searchPeople, sendRequest, unfriend } from '../services/friendsApi';
import { createUserReport } from '../services/reportsApi';
import { FriendsOverview, SearchResult } from '../types/friends';

export default function Friends() {
  const [data, setData] = useState<FriendsOverview | null>(null);
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState(''); // the text that produced the results below
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null); // friendship id waiting for "Sure?"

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

  async function reportUser(userId: string, name: string) {
    const category = window.prompt(`Report ${name} — category (e.g. Harassment, Spam, Fake profile):`);
    if (category === null) return;
    if (!category.trim()) return setError('A report category is required');
    const note = window.prompt('Describe what happened:');
    if (note === null) return;
    if (!note.trim()) return setError('Please describe what happened');
    try {
      await createUserReport({ reportedUserId: userId, category: category.trim(), note: note.trim() });
      setError('');
      window.alert('Report submitted. An admin will review it.');
    } catch (e) {
      setError(errorMessage(e, 'Could not submit report'));
    }
  }

  if (!data) return error ? <p className="error">{error}</p> : <p className="center muted">Loading your friends…</p>;

  return (
    <div>
      <div className="page-head">
        <h1>Friends <span className="badge">{data.friends.length}</span></h1>
      </div>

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
                {p.relation === 'friends' && <span className="badge">✓ Friends</span>}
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
                  onClick={() => reportUser(p.id, p.name || p.email)}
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
            <div className="big-emoji">👯</div>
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
                        💌 Poke
                      </button>
                    ) : (
                      <Link to={`/pokes?friend=${f.user.id}`}><button disabled={busy}>💌 Poke</button></Link>
                    )}
                    <Link to={`/chat?friend=${f.user.id}`}><button className="secondary" disabled={busy}>💬 Message</button></Link>
                    <Link to={`/friends/${f.user.id}/routine`}><button className="secondary" disabled={busy}>📅 Routine</button></Link>
                    <button className="secondary" onClick={() => setConfirming(f.friendshipId)}>Unfriend</button>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => reportUser(f.user.id, f.user.name || f.user.email)}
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
    </div>
  );
}
