import {
  AlarmClock,
  Award,
  Ban,
  Bell,
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  Flag,
  HandHeart,
  Images,
  LucideIcon,
  MailCheck,
  MessageCircle,
  MessageSquareText,
  PartyPopper,
  Siren,
  TriangleAlert,
  Undo2,
  UserPlus,
  X,
} from 'lucide-react';
import { NotificationType } from '../types/notifications';

// One icon and colour per kind of alert, shared by the Notifications page and the admin bell.
export const NOTIFICATION_ICONS: Record<NotificationType, { icon: LucideIcon; tone: string }> = {
  friend_request: { icon: UserPlus, tone: 'violet' },
  friend_accepted: { icon: PartyPopper, tone: 'green' },
  poke_received: { icon: HandHeart, tone: 'pink' },
  poke_accepted: { icon: CalendarCheck, tone: 'green' },
  poke_rejected: { icon: X, tone: 'gray' },
  poke_counter: { icon: CalendarClock, tone: 'violet' },
  poke_cancelled: { icon: Undo2, tone: 'gray' },
  friend_post: { icon: Images, tone: 'pink' },
  post_comment: { icon: MessageSquareText, tone: 'violet' },
  chat_message: { icon: MessageCircle, tone: 'blue' },
  task_assigned: { icon: ClipboardList, tone: 'blue' },
  task_due_soon: { icon: AlarmClock, tone: 'amber' },
  task_overdue: { icon: Siren, tone: 'red' },
  account_warning: { icon: TriangleAlert, tone: 'amber' },
  account_suspended: { icon: Ban, tone: 'red' },
  report_outcome: { icon: MailCheck, tone: 'blue' },
  badge_request: { icon: Award, tone: 'amber' },
  sos_alert: { icon: Siren, tone: 'red' },
  report_received: { icon: Flag, tone: 'red' },
};

export function NotificationIcon({ type, size = 20 }: { type: NotificationType; size?: number }) {
  const { icon: Icon, tone } = NOTIFICATION_ICONS[type] ?? { icon: Bell, tone: 'violet' };
  return (
    <span className={`notif-icon tone-${tone}`} aria-hidden="true">
      <Icon size={size} />
    </span>
  );
}
