import { TaskUser } from './adminTasks';

export type BlockReviewStatus = 'pending' | 'approved' | 'rejected';

export interface BlockReviewReport {
  id: string;
  reporterId: string;
  reportedUserId: string;
  category: string;
  note: string;
  status: string;
  actionTaken?: string | null;
  adminNote: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  reporter: { id: string; name: string | null; email: string } | null;
  // Admin who applied the moderation action that blocked the user.
  handledBy?: { id: string; name: string | null; email: string } | null;
  handledAt?: string | null;
  handledAction?: string | null;
}

export interface BlockReviewItem {
  id: string;
  status: BlockReviewStatus;
  email: string;
  createdAt: string;
  reviewedAt: string | null;
  user: TaskUser | null;
  report: BlockReviewReport | null;
  reviewedBy: { id: string; name: string | null; email: string } | null;
}
