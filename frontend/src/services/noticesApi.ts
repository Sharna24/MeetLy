import { api } from './api';

export interface NoticeRecipient {
  id: string;
  name: string | null;
  email: string;
}

export interface NoticeAttachment {
  id: string;
  type: 'pdf' | 'link';
  name: string;
  url?: string;
}

export interface NoticeAttachmentInput {
  id?: string;
  type: 'pdf' | 'link';
  name?: string;
  url?: string;
}

export type NoticeAudience = 'all' | 'departments' | 'selected';

export interface NoticeItem {
  id: string;
  title: string;
  body: string;
  createdById: string;
  createdAt: string;
  audienceType: NoticeAudience;
  departments: string[];
  attachments: NoticeAttachment[];
  recipientIds: string[];
  recipients: NoticeRecipient[];
}

export interface NewNotice {
  title: string;
  body: string;
  audienceType: 'all' | 'departments';
  departments?: string[];
  attachments?: NoticeAttachmentInput[];
}

// Notices addressed to the logged-in user.
export async function getMyNotices() {
  const { data } = await api.get<NoticeItem[]>('/notices');
  return data;
}

// Download a notice's PDF attachment using the authenticated API client.
export async function downloadNoticePdf(attachment: Pick<NoticeAttachment, 'id' | 'name'>) {
  const { data } = await api.get<Blob>(`/notices/attachments/${attachment.id}`, {
    params: { download: '1' },
    responseType: 'blob',
  });
  const blobUrl = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
  const link = document.createElement('a');
  const rawName = (attachment.name || 'document.pdf').trim() || 'document.pdf';
  link.href = blobUrl;
  link.download = rawName.toLowerCase().endsWith('.pdf') ? rawName : `${rawName}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

// Admin: every notice ever created, newest first.
export async function getAdminNotices() {
  const { data } = await api.get<NoticeItem[]>('/admin/notices');
  return data;
}

// Admin: upload a PDF and get back the attachment id to save with the notice.
export async function uploadNoticePdf(file: File) {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post<NoticeAttachment & { size?: number }>(
    '/admin/notices/attachments',
    form,
  );
  return data;
}

// Admin: create a notice visible to everyone or to chosen departments.
export async function createNotice(payload: NewNotice) {
  const { data } = await api.post<NoticeItem>('/admin/notices', payload);
  return data;
}

// Admin: edit an existing notice (including who can see it).
export async function updateNotice(id: string, payload: NewNotice) {
  const { data } = await api.patch<NoticeItem>(`/admin/notices/${id}`, payload);
  return data;
}

// Admin: delete a notice.
export async function deleteNotice(id: string) {
  const { data } = await api.delete<{ ok: boolean }>(`/admin/notices/${id}`);
  return data;
}
