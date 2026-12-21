export type TaskType =
  | 'manual'
  | 'report_review'
  | 'faculty_verification'
  | 'block_review'
  | 'other';
export type TaskStatus = 'pending' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface TaskUser {
  id: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
  role: string;
  department: string | null;
  isVerified: boolean;
  status: string;
  ghostMode: boolean;
  warningCount: number;
  blockCount: number;
  badgeTitle: string | null;
  suspendedAt?: string | null;
  suspendedUntil?: string | null;
  suspensionReason?: string | null;
}

export interface TaskReport {
  id: string;
  reporterId: string;
  reportedUserId: string;
  category: string;
  note: string;
  status: string;
  adminNote: string | null;
  createdAt: string;
}

export interface AdminLite {
  id: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
}

export interface AdminTaskItem {
  id: string;
  title: string;
  description: string;
  type: TaskType;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  completedAt: string | null;
  createdAt: string;
  createdById: string | null;
  assignedToId: string | null;
  assignedTo: TaskUser | null;
  createdBy: TaskUser | null;
  relatedReportId: string | null;
  relatedUserId: string | null;
  relatedUser: TaskUser | null;
  relatedReport: TaskReport | null;
  isOverdue: boolean;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  type?: TaskType;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate: string;
  assignedToId?: string;
  relatedReportId?: string;
  relatedUserId?: string;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string;
  type?: TaskType;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string;
  assignedToId?: string | null;
  relatedReportId?: string | null;
  relatedUserId?: string | null;
}
