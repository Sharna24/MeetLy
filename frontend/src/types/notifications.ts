export type NotificationType =
  | 'friend_request'
  | 'friend_accepted'
  | 'poke_received'
  | 'poke_accepted'
  | 'poke_rejected'
  | 'poke_counter'
  | 'poke_cancelled'
  | 'task_assigned'
  | 'task_due_soon'
  | 'task_overdue';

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
