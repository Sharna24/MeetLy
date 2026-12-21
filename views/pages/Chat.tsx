import { KeyboardEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCheck, Hand, History, MessagesSquare, SendHorizontal, Trash2 } from 'lucide-react';
import { useAuth } from '../../controllers/client/context/AuthContext';
import { errorMessage } from '../../controllers/client/services/api';
import { announceChat, deleteMessage, getConversations, getThread, markThreadRead, sendMessage } from '../../controllers/client/services/chatApi';
import ReportFlow from '../components/ReportFlow';
import GroupChat, { ChatTabs } from '../components/GroupChat';
import { AttachButton, AttachPreview, ChatPicture } from '../components/ChatPicture';
import { getSocket } from '../../controllers/client/services/socket';
import { ChatMessage, Conversation, Thread } from '../../models/types/chat';
import { ReportTarget } from '../../models/types/reports';

const MAX_LENGTH = 1000; // the same limit as the backend

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayText = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();
const nameOf = (p: { name: string | null; email: string }) => p.name || p.email;

// Clicks on buttons/links inside a reportable card should not open the Report popup.
function isInteractive(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest('button, a, input, select, textarea, label'));
}

function Avatar({ person }: { person: { name: string | null; email: string; avatarUrl: string | null } }) {
  return person.avatarUrl ? (
    <img className="avatar small-avatar" src={person.avatarUrl} alt="" referrerPolicy="no-referrer" />
  ) : (
    <div className="avatar small-avatar initial">{nameOf(person).charAt(0).toUpperCase()}</div>
  );
}

export default function Chat() {
  const { user } = useAuth();
  const me = user!.id;
  const [params, setParams] = useSearchParams();
  const friendId = params.get('friend'); // which conversation is open (kept in the address)

  const [list, setList] = useState<Conversation[] | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [text, setText] = useState('');
  const [picture, setPicture] = useState<File | null>(null); // a picture waiting to be sent
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null); // message waiting for "Unsend? Yes / No"
  const [live, setLive] = useState(false); // is the live connection working?
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null); // message being reported

  const bottomRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true); // scroll to the bottom after the next change?
  const openId = useRef<string | null>(null); // latest value of friendId for the live handlers
  openId.current = friendId;

  // ---------- loading ----------

  const loadList = useCallback(async () => {
    try { setList(await getConversations()); } catch (e) { setError(errorMessage(e, 'Could not load your chats')); }
  }, []);

  const markRead = useCallback(async (id: string) => {
    try { await markThreadRead(id); } catch { /* the number will fix itself on the next refresh */ }
  }, []);

  const loadThread = useCallback(async (id: string) => {
    try {
      const t = await getThread(id);
      if (openId.current !== id) return; // the person clicked another chat meanwhile
      stick.current = true;
      setThread(t);
      setError('');
      if (t.messages.some((m) => m.senderId === id && !m.read)) { await markRead(id); loadList(); }
    } catch (e) {
      if (openId.current === id) { setThread(null); setError(errorMessage(e, 'Could not open this chat')); }
    }
  }, [loadList, markRead]);

  useEffect(() => { loadList(); const t = setInterval(loadList, 30_000); return () => clearInterval(t); }, [loadList]);

  useEffect(() => {
    setThread(null);
    setConfirmId(null);
    setText('');
    setReportTarget(null);
    setPicture(null); // forget the picture
    if (friendId) loadThread(friendId);
  }, [friendId, loadThread]);

  // ---------- live events ----------

  useEffect(() => {
    const socket = getSocket();
    const onNew = (m: ChatMessage) => {
      const peer = m.senderId === me ? m.receiverId : m.senderId;
      if (peer === openId.current) {
        stick.current = true;
        setThread((t) => (t && !t.messages.some((x) => x.id === m.id) ? { ...t, messages: [...t.messages, m] } : t));
        if (m.senderId !== me && document.visibilityState === 'visible') markRead(peer);
      }
      loadList();
    };
    const onRead = (e: { readerId: string; friendId: string }) => {
      // my friend opened the chat: my messages to them are now "Seen"
      if (e.friendId === me && e.readerId === openId.current) {
        setThread((t) => (t ? { ...t, messages: t.messages.map((m) => (m.senderId === me ? { ...m, read: true } : m)) } : t));
      }
    };
    const onDeleted = (e: { id: string }) => {
      setThread((t) => (t ? { ...t, messages: t.messages.filter((m) => m.id !== e.id) } : t));
      loadList();
    };
    const onConnect = () => {
      setLive(true);
      loadList(); // catch up on anything missed while offline
      if (openId.current) loadThread(openId.current);
    };
    const onDisconnect = () => setLive(false);

    socket.on('chat:new', onNew);
    socket.on('chat:read', onRead);
    socket.on('chat:deleted', onDeleted);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    setLive(socket.connected);
    return () => {
      socket.off('chat:new', onNew);
      socket.off('chat:read', onRead);
      socket.off('chat:deleted', onDeleted);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [me, loadList, loadThread, markRead]);

  // Without the live connection, look for new messages every 10 seconds instead.
  useEffect(() => {
    if (live) return;
    const t = setInterval(() => { loadList(); if (openId.current) loadThread(openId.current); }, 10_000);
    return () => clearInterval(t);
  }, [live, loadList, loadThread]);

  // Keep the newest message in view.
  useLayoutEffect(() => {
    if (stick.current) { bottomRef.current?.scrollIntoView(); stick.current = false; }
  }, [thread]);

  // ---------- actions ----------

  async function send() {
    const body = text.trim();
    if (!friendId || (!body && !picture) || sending) return;
    setSending(true);
    try {
      const m = await sendMessage(friendId, body, picture);
      stick.current = true;
      setThread((t) => (t && !t.messages.some((x) => x.id === m.id) ? { ...t, messages: [...t.messages, m] } : t));
      setText('');
      setPicture(null); // picture sent
      setError('');
      loadList();
    } catch (e) {
      setError(errorMessage(e, 'The message was not sent'));
    }
    setSending(false);
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } // Shift+Enter = new line
  }

  async function loadOlder() {
    if (!friendId || !thread || thread.messages.length === 0) return;
    try {
      const older = await getThread(friendId, thread.messages[0].id);
      stick.current = false;
      setThread((t) => (t ? { ...t, hasMore: older.hasMore, messages: [...older.messages, ...t.messages] } : t));
    } catch (e) {
      setError(errorMessage(e, 'Could not load older messages'));
    }
  }

  async function unsend(id: string) {
    setConfirmId(null);
    try {
      await deleteMessage(id);
      setThread((t) => (t ? { ...t, messages: t.messages.filter((m) => m.id !== id) } : t));
      loadList();
      announceChat();
    } catch (e) {
      setError(errorMessage(e, 'Could not unsend the message'));
    }
  }

  // ---------- screen ----------

  if (params.get('tab') === 'groups') return <GroupChat />;

  const lastMine = thread ? [...thread.messages].reverse().find((m) => m.senderId === me) : undefined;

  return (
    <div>
      <div className="page-head">
        <h1>Chat</h1>
        <span className={`live ${live ? 'on' : ''}`} role="status" title={live ? 'Messages arrive instantly' : 'Checking for new messages every 10 seconds'}>
          {live ? 'Live' : 'Reconnecting…'}
        </span>
      </div>

      <ChatTabs active="friends" />

      <div className={`chat ${friendId ? 'open' : ''}`}>
        {/* ---- the friends on the left ---- */}
        <div className="chat-list">
          <div className="chat-list-head">Friends</div>
          {!list && <p className="muted small pad">Loading…</p>}
          {list && list.length === 0 && (
            <p className="muted small pad">You have no friends to chat with yet. Add friends first, then message them here.</p>
          )}
          {list?.map((c) => (
            <button
              type="button"
              key={c.friend.id}
              className={`chat-row ${c.friend.id === friendId ? 'active' : ''}`}
              onClick={() => setParams({ friend: c.friend.id })}
            >
              <Avatar person={c.friend} />
              <span className="chat-row-text">
                <strong>{nameOf(c.friend)}</strong>
                <span className="muted small chat-preview">
                  {c.lastMessage ? `${c.lastMessage.senderId === me ? 'You: ' : ''}${c.lastMessage.body || 'Photo'}` : 'Say hello'}
                </span>
              </span>
              {c.unread > 0 && <span className="nav-badge">{c.unread}</span>}
            </button>
          ))}
        </div>

        {/* ---- the conversation ---- */}
        <div className="chat-thread">
          {!friendId && (
            <div className="chat-empty">
              <div className="empty-icon"><MessagesSquare /></div>
              <p className="muted">Choose a friend on the left to start chatting.</p>
            </div>
          )}

          {friendId && (
            <>
              <div className="chat-head">
                <button type="button" className="icon-btn chat-back" aria-label="Back to all chats" onClick={() => setParams({})}>
                  <ArrowLeft size={20} />
                </button>
                {thread ? (
                  <>
                    <Avatar person={thread.friend} />
                    <span className="chat-head-text">
                      <strong>{nameOf(thread.friend)}</strong>
                      <span className="muted small">{thread.friend.email}</span>
                    </span>
                  </>
                ) : (
                  <span className="muted">Opening…</span>
                )}
              </div>

              <div className="chat-messages">
                {thread?.hasMore && (
                  <div className="center"><button type="button" className="secondary sm" onClick={loadOlder}><History size={15} /> Load older messages</button></div>
                )}
                {thread && thread.messages.length === 0 && (
                  <div className="chat-empty">
                    <div className="empty-icon"><Hand /></div>
                    <p className="muted small">No messages yet. Say hello!</p>
                  </div>
                )}

                {thread?.messages.map((m, i) => {
                  const mine = m.senderId === me;
                  const prev = thread.messages[i - 1];
                  return (
                    <div key={m.id}>
                      {(!prev || !sameDay(prev.createdAt, m.createdAt)) && <div className="chat-day">{dayText(m.createdAt)}</div>}
                      <div
                        className={`bubble-row ${mine ? 'mine' : ''} ${!mine ? 'reportable' : ''}`}
                        title={!mine ? 'Double-click to report' : undefined}
                        onDoubleClick={
                          !mine
                            ? (e) => {
                                if (isInteractive(e.target)) return;
                                setReportTarget({
                                  itemType: 'message',
                                  itemId: m.id,
                                  accusedId: thread.friend.id,
                                  accusedName: nameOf(thread.friend),
                                  preview: m.body,
                                });
                              }
                            : undefined
                        }
                      >
                        <div className={`bubble ${mine ? 'mine' : ''}`}>
                          {m.imageUrl && <ChatPicture url={m.imageUrl} />}
                          {m.body && <div className="bubble-text">{m.body}</div>}
                          <div className="bubble-meta">
                            {clock(m.createdAt)}
                            {mine && m.id === lastMine?.id && m.read && <><CheckCheck size={13} aria-hidden="true" /> Seen</>}
                          </div>
                        </div>
                        {!mine && <span className="report-hint">Double-click to report</span>}
                        {mine && (
                          confirmId === m.id ? (
                            <span className="bubble-confirm small">
                              Unsend?{' '}
                              <button type="button" className="link-btn" onClick={() => unsend(m.id)}>Yes</button>{' '}
                              <button type="button" className="link-btn" onClick={() => setConfirmId(null)}>No</button>
                            </span>
                          ) : (
                            <button type="button" className="bubble-x" title="Unsend" aria-label="Unsend this message" onClick={() => setConfirmId(m.id)}>
                              <Trash2 size={15} />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {error && <p className="error chat-error">{error}</p>}

              {picture && <AttachPreview file={picture} onRemove={() => setPicture(null)} disabled={sending} />}
              <div className="chat-compose">
                <AttachButton onPick={(f) => { setPicture(f); setError(''); }} onError={setError} disabled={!thread || sending} />
                <textarea
                  value={text}
                  maxLength={MAX_LENGTH}
                  rows={2}
                  aria-label="Message"
                  aria-describedby="chat-hint"
                  placeholder="Write a message…"
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={onKey}
                  disabled={!thread}
                />
                <button type="button" onClick={send} disabled={!thread || sending || (text.trim() === '' && !picture)} aria-label="Send message">
                  <SendHorizontal size={18} /> <span className="send-label">Send</span>
                </button>
              </div>
              <div className="chat-foot">
                <span id="chat-hint" className="chat-hint">Enter to send · Shift + Enter for a new line</span>
                {text.length > MAX_LENGTH - 100 && <span className="chat-count">{text.length} / {MAX_LENGTH}</span>}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Report modal + optional "Do you also want to block...?" prompt */}
      <ReportFlow
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onBlocked={(blockedId) => {
          // Blocking hides the conversation; close it and refresh the list.
          if (blockedId === friendId) setParams({});
          loadList();
        }}
      />
    </div>
  );
}
