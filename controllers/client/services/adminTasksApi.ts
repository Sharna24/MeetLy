import { AdminLite, AdminTaskItem, CreateTaskInput, UpdateTaskInput } from '../../../models/types/adminTasks';
import { api } from './api';

// All calls to the admin task scheduler backend live here.
export async function getAdminTasks(): Promise<AdminTaskItem[]> {
  const r = await api.get<AdminTaskItem[]>('/admin/tasks');
  return r.data;
}

export async function getAdminTasksFiltered(filters: {
  status?: string;
  priority?: string;
  overdue?: boolean;
  assignedToMe?: boolean;
}): Promise<AdminTaskItem[]> {
  const r = await api.get<AdminTaskItem[]>('/admin/tasks', { params: filters });
  return r.data;
}

export async function getAdminTask(id: string): Promise<AdminTaskItem> {
  const r = await api.get<AdminTaskItem>(`/admin/tasks/${id}`);
  return r.data;
}

export async function getTaskAdmins(): Promise<AdminLite[]> {
  const r = await api.get<AdminLite[]>('/admin/tasks/admins');
  return r.data;
}

export async function createAdminTask(input: CreateTaskInput): Promise<AdminTaskItem> {
  const r = await api.post<AdminTaskItem>('/admin/tasks', input);
  return r.data;
}

export async function updateAdminTask(id: string, input: UpdateTaskInput): Promise<AdminTaskItem> {
  const r = await api.patch<AdminTaskItem>(`/admin/tasks/${id}`, input);
  return r.data;
}

export async function markAdminTaskDone(id: string): Promise<AdminTaskItem> {
  const r = await api.patch<AdminTaskItem>(`/admin/tasks/${id}/done`);
  return r.data;
}

export async function deleteAdminTask(id: string): Promise<void> {
  await api.delete(`/admin/tasks/${id}`);
}
