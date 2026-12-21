export type BadgeCategory = 'comment' | 'chat' | 'post' | 'overall' | 'custom';
export type BadgeRequestStatus = 'pending' | 'accepted' | 'declined';

export interface ActiveUserRank {
  id: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
  department: string | null;
  role: string;
  badgeTitle: string | null;
  commentCount: number;
  chatCount: number;
  postCount: number;
  overallScore: number;
  hasPendingBadge: boolean;
}

export interface BadgeRequestItem {
  id: string;
  userId: string;
  title: string;
  category: BadgeCategory;
  reason: string | null;
  status: BadgeRequestStatus;
  respondedAt: string | null;
  createdAt: string;
  user: { id: string; name: string | null; email: string; avatarUrl: string | null } | null;
  awardedBy: { id: string; name: string | null; email: string } | null;
}

export interface MostActiveOverview {
  leaders: Record<'comment' | 'chat' | 'post' | 'overall', ActiveUserRank | null>;
  rankings: Record<'comment' | 'chat' | 'post' | 'overall', ActiveUserRank[]>;
  recentRequests: BadgeRequestItem[];
}
