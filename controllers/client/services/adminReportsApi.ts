import {
  AdminReportDetail,
  AdminReportQuery,
  AdminReportRow,
  ReportActionInput,
  ReportActionResult,
} from '../../../models/types/reports';
import { api } from './api';

// Admin moderation API. Every call is protected by the admin cookie; the backend writes
// an audit log row for every evidence view and every action.

export async function listAdminReports(query: AdminReportQuery): Promise<AdminReportRow[]> {
  const params: Record<string, string> = {};
  if (query.status) params.status = query.status;
  if (query.category) params.category = query.category;
  if (query.itemType) params.itemType = query.itemType;
  if (query.sort) params.sort = query.sort;
  const { data } = await api.get<AdminReportRow[]>('/admin/reports', { params });
  return data;
}

export async function getAdminReport(id: string): Promise<AdminReportDetail> {
  const { data } = await api.get<AdminReportDetail>(`/admin/reports/${id}`);
  return data;
}

export async function applyReportAction(id: string, input: ReportActionInput): Promise<ReportActionResult> {
  const { data } = await api.patch<ReportActionResult>(`/admin/reports/${id}/action`, input);
  return data;
}

// Loads an admin-only evidence image with cookies and returns a temporary blob URL.
export async function getEvidenceImageBlobUrl(evidenceImageUrl: string): Promise<string> {
  const { data } = await api.get<Blob>(evidenceImageUrl, { responseType: 'blob' });
  return URL.createObjectURL(data);
}
