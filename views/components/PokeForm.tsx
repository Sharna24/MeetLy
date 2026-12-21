import { FormEvent, useState } from 'react';
import { BookOpen, Coffee, HandHeart, MessagesSquare, Send, Utensils } from 'lucide-react';
import { errorMessage } from '../../controllers/client/services/api';
import { sendPoke } from '../../controllers/client/services/pokesApi';
import { FriendRow } from '../../models/types/friends';
import { PickedTime } from '../../models/types/pokes';
import TimePicker from './TimePicker';

interface Props {
  friends: FriendRow[];
  today: string;
  lastDay: string;
  friendId?: string;      // a friend chosen in advance (from the Friends page)
  onSent: () => void;
  onCancel: () => void;
}

// Quick reasons the sender can tap instead of typing.
const IDEAS = [
  { text: 'Lunch?', icon: Utensils },
  { text: 'Coffee?', icon: Coffee },
  { text: 'Study together?', icon: BookOpen },
  { text: 'Just chat?', icon: MessagesSquare },
];

// Send a poke in 3 steps: pick a friend, pick a time you are both free, say why.
export default function PokeForm({ friends, today, lastDay, friendId, onSent, onCancel }: Props) {
  const [friend, setFriend] = useState(friendId ?? '');
  const [time, setTime] = useState<PickedTime | null>(null);
  const [motive, setMotive] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const selectedFriend = friends.find((f) => f.user.id === friend);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!friend || !time || !motive.trim()) return;
    setBusy(true);
    setError('');
    try {
      await sendPoke(friend, motive.trim(), time);
      onSent();
    } catch (err) {
      setError(errorMessage(err, 'Could not send the poke'));
      setBusy(false);
    }
  }

  return (
    <form className="panel" onSubmit={onSubmit}>
      <h2><HandHeart size={18} /> Send a poke</h2>

      <label htmlFor="poke-friend">Who?</label>
      <select id="poke-friend" value={friend} onChange={(e) => { setFriend(e.target.value); setTime(null); }}>
        <option value="">Choose a friend</option>
        {friends.map((f) => (
          <option key={f.user.id} value={f.user.id} disabled={f.user.ghostMode}>
            {f.user.name || f.user.email}{f.user.ghostMode ? ' (Ghost Mode, unavailable)' : ''}
          </option>
        ))}
      </select>

      {selectedFriend?.user.ghostMode && (
        <p className="warn-list">
          {selectedFriend.user.name || selectedFriend.user.email} is in Ghost Mode right now, so they can't receive pokes. Choose another friend.
        </p>
      )}

      {friend && (
        <TimePicker key={friend} friendId={friend} today={today} lastDay={lastDay} onChange={setTime} />
      )}

      {friend && time && (
        <>
          <label htmlFor="poke-motive">What for?</label>
          <div className="chips ideas">
            {IDEAS.map((idea) => (
              <button type="button" key={idea.text} className="secondary" onClick={() => setMotive(idea.text)}>
                <idea.icon size={15} /> {idea.text}
              </button>
            ))}
          </div>
          <input id="poke-motive" value={motive} onChange={(e) => setMotive(e.target.value)} maxLength={140} placeholder="Or write your own, like: Lunch at the canteen?" />
        </>
      )}

      {error && <p className="error">{error}</p>}

      <div className="form-actions">
        <button disabled={busy || !friend || !time || !motive.trim()}><Send size={16} /> {busy ? 'Sending…' : 'Send poke'}</button>
        <button type="button" className="secondary" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}
