import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { HandHeart, MapPinned } from 'lucide-react';
import UserAvatar from './UserAvatars';
import { getFriendLocations } from '../../controllers/client/services/safetyApi';
import { FriendCheckIn } from '../../models/types/safety';

const untilText = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// Home: friends who chose to share where they are on campus.
export default function FriendLocations() {
  const [rows, setRows] = useState<FriendCheckIn[] | null>(null);

  useEffect(() => {
    let current = true;
    const load = () => getFriendLocations().then((r) => { if (current) setRows(r); }).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => { current = false; clearInterval(t); };
  }, []);

  if (rows === null) return null;

  return (
    <div className="panel">
      <h2><MapPinned size={18} /> Friends on campus <span className="badge">{rows.length}</span></h2>
      {rows.length === 0 ? (
        <p className="muted">No friends are sharing their location right now.</p>
      ) : (
        <div className="people">
          {rows.map((r) => (
            <div className="person" key={r.user.id}>
              <UserAvatar user={r.user} small />
              <div className="person-text">
                <strong>{r.user.name ?? 'Friend'}</strong>
                <div className="muted">
                  {r.buildingName}{r.room ? ` · ${r.room}` : ''} · until {untilText(r.expiresAt)}
                </div>
              </div>
              <div className="person-actions">
                <Link to={`/pokes?friend=${r.user.id}`} className="btn secondary"><HandHeart size={16} /> Poke</Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}