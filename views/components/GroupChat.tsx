import { KeyboardEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, History, LogOut, MessageCircle, MessagesSquare, PartyPopper, Plus, SendHorizontal, Settings2, Trash2, UserMinus, UsersRound, X } from 'lucide-react';
import { useAuth } from '../../controllers/client/context/AuthContext';
import { errorMessage } from '../../controllers/client/services/api';
import { announceChat } from '../../controllers/client/services/chatApi';
import { getFriends } from '../../controllers/client/services/friendsApi';
import {
  addGroupMembers, createGroup, deleteGroup, deleteGroupMessage, getGroup, getGroups, getGroupThread, leaveGroup,
  markGroupRead, removeGroupMember, renameGroup, sendGroupMessage,
} from '../../controllers/client/services/groupsApi';
import { getSocket } from '../../controllers/client/services/socket';
import { FriendRow } from '../../models/types/friends';
import { GroupDetails, GroupMessage, GroupSummary, GroupThread } from '../../models/types/groups';

const MAX_LENGTH = 1000; // the same limit as the backend
const MAX_NAME = 40;

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayText = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();
const nameOf = (p: { name: string | null; email: string }) => p.name || p.email;

function Avatar({ person }: { person: { name: string | null; email: string; avatarUrl: string | null } }) {
  return person.avatarUrl ? (
    <img className="avatar small-avatar" src={person.avatarUrl} alt="" referrerPolicy="no-referrer" />
  ) : (
    <div className="avatar small-avatar initial">{nameOf(person).charAt(0).toUpperCase()}</div>
  );
}

// The two tabs at the top of the Chat page: one-to-one chats and group chats.
export function ChatTabs({ active }: { active: 'friends' | 'groups' }) {
  const [, setParams] = useSearchParams();
  return (
    <div className="chat-tabs" role="tablist" aria-label="Kind of chat">
      <button type="button" role="tab" aria-selected={active === 'friends'} className={active === 'friends' ? 'active' : ''} onClick={() => setParams({})}>
        <MessageCircle size={16} /> Friends
      </button>
      <button type="button" role="tab" aria-selected={active === 'groups'} className={active === 'groups' ? 'active' : ''} onClick={() => setParams({ tab: 'groups' })}>
        <UsersRound size={16} /> Groups
      </button>
    </div>
  );
}

// ---------- make a new group ----------

function NewGroupModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getFriends().then((o) => setFriends(o.friends)).catch((e) => setError(errorMessage(e, 'Could not load your friends')));
  }, []);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  async function submit() {
    if (!name.trim() || picked.length === 0 || busy) return;
    setBusy(true);
    setError('');
    try {
      const g = await createGroup(name.trim(), picked);
      onCreated(g.id);
    } catch (e) {
      setError(errorMessage(e, 'Could not make the group'));
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="New group" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>New group</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
        <label htmlFor="group-name">Group name</label>
        <input id="group-name" value={name} maxLength={MAX_NAME} placeholder="For example: CSE470 project team" onChange={(e) => setName(e.target.value)} autoFocus />

        <label>Add friends</label>
        {!friends && <p className="muted small">Loading…</p>}
        {friends && friends.length === 0 && <p className="muted small">You have no friends to add yet. Add friends first.</p>}
        <div className="pick-list">
          {friends?.map((f) => (
            <label key={f.user.id} className="pick-row">
              <input type="checkbox" checked={picked.includes(f.user.id)} onChange={() => toggle(f.user.id)} />
              <Avatar person={f.user} />
              <span>{nameOf(f.user)}</span>
            </label>
          ))}
        </div>
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          <button type="button" disabled={busy || !name.trim() || picked.length === 0} onClick={submit}>{busy ? 'Making…' : `Make group (${picked.length + 1} people)`}</button>
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ---------- the people in a group ----------

function GroupManager({ groupId, me, onClose, onChanged, onGone }: { groupId: string; me: string; onClose: () => void; onChanged: () => void; onGone: () => void }) {
  const [details, setDetails] = useState<GroupDetails | null>(null);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [name, setName] = useState('');
  const [toAdd, setToAdd] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<'leave' | 'delete' | null>(null);

  const apply = (d: GroupDetails) => { setDetails(d); setName(d.name); onChanged(); };

  useEffect(() => {
    getGroup(groupId).then((d) => { setDetails(d); setName(d.name); }).catch((e) => setError(errorMessage(e, 'Could not open the group')));
    getFriends().then((o) => setFriends(o.friends)).catch(() => undefined);
  }, [groupId]);

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await job(); } catch (e) { setError(errorMessage(e, 'That did not work')); }
    setBusy(false);
  }

  if (!details) {
    return (
      <div className="modal-backdrop" onClick={onClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>{error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>}</div>
      </div>
    );
  }

  const inGroup = new Set(details.members.map((m) => m.id));
  const canAdd = friends.filter((f) => !inGroup.has(f.user.id));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Group details" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{details.name}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>

        {details.iAmOwner && (
          <div className="rename-row">
            <input aria-label="Group name" value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} />
            <button type="button" className="secondary sm" disabled={busy || !name.trim() || name.trim() === details.name}
              onClick={() => run(async () => apply(await renameGroup(groupId, name.trim())))}>Rename</button>
          </div>
        )}

        <div className="chat-list-head">{details.members.length} people</div>
        <ul className="member-list">
          {details.members.map((m) => (
            <li key={m.id}>
              <Avatar person={m} />
              <span className="member-name">{nameOf(m)}{m.id === me ? ' (you)' : ''}</span>
              {m.isOwner && <span className="chip neutral">Owner</span>}
              {details.iAmOwner && m.id !== me && (
                <button type="button" className="icon-btn" title="Remove from the group" aria-label={`Remove ${nameOf(m)}`} disabled={busy}
                  onClick={() => run(async () => apply(await removeGroupMember(groupId, m.id)))}>
                  <UserMinus size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>

        {details.iAmOwner && canAdd.length > 0 && (
          <>
            <div className="chat-list-head">Add friends</div>
            <div className="pick-list">
              {canAdd.map((f) => (
                <label key={f.user.id} className="pick-row">
                  <input type="checkbox" checked={toAdd.includes(f.user.id)} onChange={() => setToAdd((p) => (p.includes(f.user.id) ? p.filter((x) => x !== f.user.id) : [...p, f.user.id]))} />
                  <Avatar person={f.user} />
                  <span>{nameOf(f.user)}</span>
                </label>
              ))}
            </div>
            <div className="form-actions">
              <button type="button" className="secondary sm" disabled={busy || toAdd.length === 0}
                onClick={() => run(async () => { apply(await addGroupMembers(groupId, toAdd)); setToAdd([]); })}>Add {toAdd.length || ''} to the group</button>
            </div>
          </>
        )}

        {error && <p className="error">{error}</p>}

        <div className="form-actions group-actions">
          <Link className="btn secondary" to={`/group-pokes?group=${groupId}`} onClick={onClose}><PartyPopper size={16} /> Poke this group</Link>
          {sure === null && <button type="button" className="secondary" onClick={() => setSure('leave')}><LogOut size={16} /> Leave group</button>}
          {sure === null && details.iAmOwner && <button type="button" className="secondary danger" onClick={() => setSure('delete')}><Trash2 size={16} /> Delete group</button>}
          {sure === 'leave' && (
            <span className="small">Leave this group?{' '}
              <button type="button" className="link-btn" disabled={busy} onClick={() => run(async () => { await leaveGroup(groupId); onGone(); })}>Yes</button>{' '}
              <button type="button" className="link-btn" onClick={() => setSure(null)}>No</button></span>
          )}
          {sure === 'delete' && (
            <span className="small">Delete it for everybody? The messages are lost.{' '}
              <button type="button" className="link-btn" disabled={busy} onClick={() => run(async () => { await deleteGroup(groupId); onGone(); })}>Yes, delete</button>{' '}
              <button type="button" className="link-btn" onClick={() => setSure(null)}>No</button></span>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- the Groups tab ----------

export default function GroupChat() {
  const { user } = useAuth();
  const me = user!.id;
  const [params, setParams] = useSearchParams();
  const groupId = params.get('group'); // which group is open (kept in the address)

  const [list, setList] = useState<GroupSummary[] | null>(null);
  const [thread, setThread] = useState<GroupThread | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true); // scroll to the bottom after the next change?
  const openId = useRef<string | null>(null); // latest value of groupId for the live handlers
  openId.current = groupId;

  const open = useCallback((id: string | null) => setParams(id ? { tab: 'groups', group: id } : { tab: 'groups' }), [setParams]);

  // ---------- loading ----------

  const loadList = useCallback(async () => {
    try { setList(await getGroups()); } catch (e) { setError(errorMessage(e, 'Could not load your groups')); }
  }, []);

  const markRead = useCallback(async (id: string) => {
    try { await markGroupRead(id); announceChat(); } catch { /* the number fixes itself on the next refresh */ }
  }, []);

  const loadThread = useCallback(async (id: string) => {
    try {
      const t = await getGroupThread(id);
      if (openId.current !== id) return; // another group was opened meanwhile
      stick.current = true;
      setThread(t);
      setError('');
      await markRead(id);
      loadList();
    } catch (e) {
      if (openId.current === id) { setThread(null); setError(errorMessage(e, 'Could not open this group')); open(null); loadList(); }
    }
  }, [loadList, markRead, open]);

  useEffect(() => { loadList(); const t = setInterval(loadList, 30_000); return () => clearInterval(t); }, [loadList]);

  useEffect(() => {
    setThread(null);
    setConfirmId(null);
    setText('');
    setManaging(false);
    if (groupId) loadThread(groupId);
  }, [groupId, loadThread]);

  // ---------- live events ----------

  useEffect(() => {
    const socket = getSocket();
    const onNew = (m: GroupMessage) => {
      if (m.groupId === openId.current) {
        stick.current = true;
        setThread((t) => (t && !t.messages.some((x) => x.id === m.id) ? { ...t, messages: [...t.messages, m] } : t));
        if (m.sender.id !== me && document.visibilityState === 'visible') markRead(m.groupId);
      }
      loadList();
    };
    const onDeleted = (e: { id: string; groupId: string }) => {
      if (e.groupId === openId.current) setThread((t) => (t ? { ...t, messages: t.messages.filter((m) => m.id !== e.id) } : t));
      loadList();
    };
    const onChanged = (e: { groupId: string }) => {
      loadList();
      if (e.groupId === openId.current) loadThread(e.groupId); // a name change shows up; if I was removed this closes the group
    };
    const onRead = () => { loadList(); announceChat(); };
    const onConnect = () => { setLive(true); loadList(); if (openId.current) loadThread(openId.current); };
    const onDisconnect = () => setLive(false);

    socket.on('group:new', onNew);
    socket.on('group:deleted', onDeleted);
    socket.on('group:changed', onChanged);
    socket.on('group:read', onRead);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    setLive(socket.connected);
    return () => {
      socket.off('group:new', onNew);
      socket.off('group:deleted', onDeleted);
      socket.off('group:changed', onChanged);
      socket.off('group:read', onRead);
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
    if (!groupId || !body || sending) return;
    setSending(true);
    try {
      const m = await sendGroupMessage(groupId, body);
      stick.current = true;
      setThread((t) => (t && !t.messages.some((x) => x.id === m.id) ? { ...t, messages: [...t.messages, m] } : t));
      setText('');
      setError('');
      loadList();
      announceChat();
    } catch (e) {
      setError(errorMessage(e, 'The message was not sent'));
    }
    setSending(false);
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } // Shift+Enter = new line
  }

  async function loadOlder() {
    if (!groupId || !thread || thread.messages.length === 0) return;
    try {
      const older = await getGroupThread(groupId, thread.messages[0].id);
      stick.current = false;
      setThread((t) => (t ? { ...t, hasMore: older.hasMore, messages: [...older.messages, ...t.messages] } : t));
    } catch (e) {
      setError(errorMessage(e, 'Could not load older messages'));
    }
  }

  async function unsend(id: string) {
    setConfirmId(null);
    if (!groupId) return;
    try {
      await deleteGroupMessage(groupId, id);
      setThread((t) => (t ? { ...t, messages: t.messages.filter((m) => m.id !== id) } : t));
      loadList();
    } catch (e) {
      setError(errorMessage(e, 'Could not unsend the message'));
    }
  }

  // ---------- screen ----------

  const current = list?.find((g) => g.id === groupId);

  return (
    <div>
      <div className="page-head">
        <h1>Chat</h1>
        <span className={`live ${live ? 'on' : ''}`} role="status" title={live ? 'Messages arrive instantly' : 'Checking for new messages every 10 seconds'}>
          {live ? 'Live' : 'Reconnecting…'}
        </span>
      </div>
      <ChatTabs active="groups" />

      <div className={`chat ${groupId ? 'open' : ''}`}>
        {/* ---- the groups on the left ---- */}
        <div className="chat-list">
          <div className="chat-list-head">Groups</div>
          <button type="button" className="secondary sm new-group-btn" onClick={() => setCreating(true)}><Plus size={15} /> New group</button>
          {!list && <p className="muted small pad">Loading…</p>}
          {list && list.length === 0 && <p className="muted small pad">No groups yet. Make one for a project team or a circle of friends.</p>}
          {list?.map((g) => (
            <button type="button" key={g.id} className={`chat-row ${g.id === groupId ? 'active' : ''}`} onClick={() => open(g.id)}>
              <div className="avatar small-avatar initial"><UsersRound size={18} /></div>
              <span className="chat-row-text">
                <strong>{g.name}</strong>
                <span className="muted small chat-preview">
                  {g.lastMessage ? `${g.lastMessage.senderId === me ? 'You' : g.lastMessage.senderName}: ${g.lastMessage.body}` : `${g.memberCount} people`}
                </span>
              </span>
              {g.unread > 0 && <span className="nav-badge">{g.unread}</span>}
            </button>
          ))}
        </div>

        {/* ---- the conversation ---- */}
        <div className="chat-thread">
          {!groupId && (
            <div className="chat-empty">
              <div className="empty-icon"><MessagesSquare /></div>
              <p className="muted">Choose a group on the left, or make a new one.</p>
            </div>
          )}

          {groupId && (
            <>
              <div className="chat-head">
                <button type="button" className="icon-btn chat-back" aria-label="Back to all groups" onClick={() => open(null)}><ArrowLeft size={20} /></button>
                {thread ? (
                  <>
                    <div className="avatar small-avatar initial"><UsersRound size={18} /></div>
                    <span className="chat-head-text">
                      <strong>{thread.group.name}</strong>
                      <span className="muted small">{current ? `${current.memberCount} people` : 'Group chat'}</span>
                    </span>
                    <button type="button" className="secondary sm head-action" onClick={() => setManaging(true)}><Settings2 size={15} /> People</button>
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
                  <div className="chat-empty"><p className="muted small">No messages yet. Say hello to the group!</p></div>
                )}
                {thread?.messages.map((m, i) => {
                  const mine = m.sender.id === me;
                  const prev = thread.messages[i - 1];
                  return (
                    <div key={m.id}>
                      {(!prev || !sameDay(prev.createdAt, m.createdAt)) && <div className="chat-day">{dayText(m.createdAt)}</div>}
                      <div className={`bubble-row ${mine ? 'mine' : ''}`}>
                        <div className={`bubble ${mine ? 'mine' : ''}`}>
                          {!mine && <div className="bubble-sender">{nameOf(m.sender)}</div>}
                          <div className="bubble-text">{m.body}</div>
                          <div className="bubble-meta">{clock(m.createdAt)}</div>
                        </div>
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

              <div className="chat-compose">
                <textarea
                  value={text}
                  maxLength={MAX_LENGTH}
                  rows={2}
                  aria-label="Message"
                  placeholder="Write a message to the group…"
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={onKey}
                  disabled={!thread}
                />
                <button type="button" onClick={send} disabled={!thread || sending || text.trim() === ''} aria-label="Send message">
                  <SendHorizontal size={18} /> <span className="send-label">Send</span>
                </button>
              </div>
              <div className="chat-foot">
                <span className="chat-hint">Enter to send · Shift + Enter for a new line</span>
                {text.length > MAX_LENGTH - 100 && <span className="chat-count">{text.length} / {MAX_LENGTH}</span>}
              </div>
            </>
          )}
        </div>
      </div>

      {creating && <NewGroupModal onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); loadList(); open(id); }} />}
      {managing && groupId && (
        <GroupManager
          groupId={groupId}
          me={me}
          onClose={() => setManaging(false)}
          onChanged={() => { loadList(); loadThread(groupId); }}
          onGone={() => { setManaging(false); open(null); loadList(); announceChat(); }}
        />
      )}
    </div>
  );
}
