import { PublicUser } from '../../models/types/safety';

// Same look as the avatars on Profile: the picture, or the first letter of the name.
export default function UserAvatar({ user, small = false }: { user: Pick<PublicUser, 'name' | 'avatarUrl'>; small?: boolean }) {
  const size = small ? ' small-avatar' : '';
  if (user.avatarUrl) {
    return <img className={`avatar${size}`} src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />;
  }
  return <div className={`avatar initial${size}`}>{(user.name ?? '?').charAt(0).toUpperCase()}</div>;
}