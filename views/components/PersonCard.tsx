import { ReactNode } from 'react';
import { Ghost, GraduationCap } from 'lucide-react';
import { Person } from '../../models/types/friends';

interface Props {
  person: Person;
  note?: string;       // a small extra line, like "Friends since 12 Dec"
  children?: ReactNode; // the buttons on the right
}

// One person in a list: picture (or first letter), name, email, department, and some buttons.
export default function PersonCard({ person, note, children }: Props) {
  const label = person.name || person.email;
  return (
    <div className="person">
      {person.avatarUrl ? (
        <img className="avatar" src={person.avatarUrl} alt="" referrerPolicy="no-referrer" />
      ) : (
        <div className="avatar initial">{label.charAt(0).toUpperCase()}</div>
      )}
      <div className="person-text">
        <strong>{label}</strong>
        {person.role === 'faculty' && <span className="tag faculty"><GraduationCap /> Faculty</span>}
        {person.ghostMode && <span className="tag ghost"><Ghost /> Ghost Mode</span>}
        <div className="muted small">{person.email}</div>
        {(person.department || note) && (
          <div className="muted small">{[person.department, note].filter(Boolean).join(' · ')}</div>
        )}
      </div>
      {children && <div className="person-actions">{children}</div>}
    </div>
  );
}
