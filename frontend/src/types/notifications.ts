export type NotificationType =
  | 'friend_request'
  | 'friend_accepted'
  | 'poke_received'
  | 'poke_accepted'
  | 'poke_rejected'
  | 'poke_counter'
  | 'poke_cancelled'
  | 'friend_post'
  | 'post_comment'
  | 'chat_message'
  | 'task_assigned'
  | 'task_due_soon'
  | 'task_overdue'
  | 'account_warning'
  | 'account_suspended'
  | 'report_outcome'
  | 'badge_request'
  | 'sos_alert'
  | 'report_received';

// One alert as the backend sends it.
export interface NotificationItem {
  id: string;
  type: NotificationType;
  message: string;      // "Fatema sent you a friend request"
  link: string;         // the page to open, like "/pokes"
  read: boolean;
  createdAt: string;
  actor: { id: string; name: string | null; avatarUrl: string | null } | null;
}

export interface NotificationsOverview {
  unread: number;
  items: NotificationItem[];
}
