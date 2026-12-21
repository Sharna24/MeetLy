// Trust & safety types shared by the Report popup, Blocked users settings and the admin
// reports table / full report popup.
import { Person } from './friends';

export const REPORT_CATEGORIES = [
  'Harassment',
  'Sexual offence',
  'Violence or threats',
  'Hate speech',
  'Spam',
  'Fake account',
  'Other',
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_ITEM_TYPES = ['message', 'poke', 'post', 'comment'] as const;
export type ReportItemType = (typeof REPORT_ITEM_TYPES)[number];

export const REPORT_VALIDATED_STATUSES = ['pending', 'reviewed', 'resolved', 'dismissed'] as const;
export type ReportValidatedStatus = (typeof REPORT_VALIDATED_STATUSES)[number];

export const REPORT_ACTION_TYPES = ['dismiss', 'warn', 'suspend', 'mark_resolved'] as const;
export type ReportActionType = (typeof REPORT_ACTION_TYPES)[number];

// What a screen hands to the Report popup. The popup sends ONLY itemType + itemId to the
// server (never the text of the item); preview/accusedName are only used for display.
export interface ReportTarget {
  itemType: ReportItemType;
  itemId: string;
  accusedId: string;
  accusedName: string;
  preview?: string;
}

export interface CreateReportInput {
  itemType: ReportItemType;
  itemId: string;
  category: ReportCategory;
  reason?: string;
}

export interface ReportCreated {
  id: string;
  itemType: ReportItemType;
  itemId: string;
  category: ReportCategory;
  note: string;
  reason: string;
  status: string;
  validatedStatus: ReportValidatedStatus;
  reportedUserId: string;
  createdAt: string;
  accused: { id: string; name: string | null; email: string | null };
}

// Settings -> Blocked users.
export interface BlockedUserRow {
  id: string;
  createdAt: string;
  user: Person;
}

export interface BlockResult {
  blocked: boolean;
  createdAt?: string;
}

// ------------------------------------------------------------------ admin reports table

export interface ReportUserBrief {
  id: string;
  username: string | null;
  name: string | null;
  email: string | null;
}

export interface AdminReportRow {
  id: string;
  reportId: string;
  reporter: ReportUserBrief;
  accused: ReportUserBrief;
  reporterUsername: string | null;
  accusedUsername: string | null;
  category: ReportCategory | string;
  itemType: ReportItemType | 'user';
  date: string;
  createdAt: string;
  status: ReportValidatedStatus;
  legacyStatus: string;
  hasEvidence: boolean;
}

export interface AdminReportQuery {
  status?: ReportValidatedStatus;
  category?: ReportCategory;
  itemType?: ReportItemType;
  sort?: 'asc' | 'desc';
}

// ------------------------------------------------------------------ full report popup

export interface ReportUserFull extends ReportUserBrief {
  avatarUrl: string | null;
  role: string | null;
  department: string | null;
  status: string | null;
  isVerified: boolean | null;
  ghostMode: boolean | null;
  warningCount: number;
  blockCount: number;
  suspendedAt: string | null;
  suspendedUntil: string | null;
  suspensionReason: string | null;
  createdAt: string | null;
}

export interface EvidenceItem {
  id: string;
  itemType: ReportItemType;
  originalItemId: string;
  senderId: string | null;
  receiverId: string | null;
  senderLabel: string | null;
  receiverLabel: string | null;
  sender: { id: string; label: string | null } | null;
  receiver: { id: string; label: string | null } | null;
  textContent: string | null;
  imageUrl: string | null;
  evidenceImageUrl: string | null; // admin-only route to the copied image
  metadata: Record<string, unknown> | null;
  originalCreatedAt: string;
  capturedAt: string;
  isContext: boolean;
  contextDirection: 'before' | 'after' | null;
  contextIndex: number | null;
}

export interface EvidenceBlock {
  primary: EvidenceItem | null;
  items: EvidenceItem[];
  contextBeforeCount: number;
  contextAfterCount: number;
  hasContext: boolean;
}

export interface SeverityInfo {
  level: 'Low' | 'Medium' | 'High';
  score: number;
  reasons: string[];
}

export interface PreviousReportRow {
  id: string;
  category: string;
  date: string;
  status: ReportValidatedStatus;
  actionTaken: string | null;
}

export interface WarningRow {
  id: string | null;
  message: string;
  category: string;
  createdAt: string;
  reportId: string | null;
  admin: { id: string; name: string | null; email: string } | null;
}

export interface AccusedHistory {
  previousReports: PreviousReportRow[];
  previousValidCount: number;
  dismissedCount: number;
  warningsReceived: number;
  warnings: WarningRow[];
  everSuspended: boolean;
  suspendedAt: string | null;
  suspendedUntil: string | null;
  suspensionReason: string | null;
  currentlySuspended: boolean;
  accountStatus: string | null;
  blockedByCount: number;
  reporterBlockedAccused: boolean;
  reporterBlockedAccusedAfterReport: boolean;
  severity: SeverityInfo;
}

export interface AuditLogRow {
  id: string;
  action: string;
  details: string | null;
  createdAt: string;
  admin: { id: string; name: string | null; email: string } | null;
}

export interface AdminReportDetail {
  id: string;
  reportId: string;
  status: ReportValidatedStatus;
  legacyStatus: string;
  category: string;
  itemType: ReportItemType | 'user';
  reason: string;
  note: string;
  adminNote: string | null;
  actionTaken: string | null;
  createdAt: string;
  resolvedAt: string | null;
  reporter: ReportUserFull;
  accused: ReportUserFull;
  evidence: EvidenceBlock;
  history: AccusedHistory;
  severity: SeverityInfo;
  auditLog: AuditLogRow[];
}

export interface ReportActionInput {
  action: ReportActionType;
  note: string;
  message?: string;
  reason?: string;
  durationDays?: number;
}

export interface ReportActionResult {
  id: string;
  reportId: string;
  action: ReportActionType;
  status: ReportValidatedStatus;
  legacyStatus: string;
  actionTaken: string | null;
  adminNote: string | null;
  resolvedAt: string | null;
  warning: { id: string; message: string; category: string } | null;
  suspension: { durationDays: number; suspendedUntil: string; reason: string } | null;
  reporterNotified: boolean;
  accusedNotified: boolean;
}
