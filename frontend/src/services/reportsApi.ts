import { api } from './api';

export interface NewReport {
  reportedUserId: string;
  category: string;
  note: string;
}

// Submit a report about another user. An admin reviews it later.
export async function createReport(payload: NewReport) {
  const { data } = await api.post('/reports', payload);
  return data;
}
