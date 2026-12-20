import { TaskUser } from './adminTasks';

export type BlockReviewStatus = 'pending' | 'approved' | 'rejected';

export interface BlockReviewReport {
  id: string;
  reporterId: string;
  reportedUserId: string;
  category: string;
  note: string;
  status: string;
  adminNote: string | null;
  createdAt: string;
  reporter: { id: string; name: string | null; email: string } | null;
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
