import { CreateReportInput, ReportCreated } from '../../../models/types/reports';
import { api } from './api';

// Submit a report for a message, poke or post. Only the item's id and the category/reason
// are sent - the server reads and snapshots the real record itself.
export async function createReport(payload: CreateReportInput): Promise<ReportCreated> {
  const body: CreateReportInput = {
    itemType: payload.itemType,
    itemId: payload.itemId,
    category: payload.category,
  };
  const reason = payload.reason?.trim();
  if (reason) body.reason = reason;
  const { data } = await api.post<ReportCreated>('/reports', body);
  return data;
}

// Legacy user-level report (used by the "Report" button on a friends search result).
// Only the user id, category and note are sent; the server stores it with the reporter.
export async function createUserReport(payload: {
  reportedUserId: string;
  category: string;
  note: string;
}): Promise<ReportCreated> {
  const { data } = await api.post<ReportCreated>('/reports', payload);
  return data;
}
