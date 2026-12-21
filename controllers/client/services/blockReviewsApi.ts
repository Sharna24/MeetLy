import { BlockReviewItem } from '../../../models/types/blockReviews';
import { api } from './api';

// Public: a blocked user asks the admins to review their block.
export async function requestBlockReview(email: string) {
  const r = await api.post<{ id: string; status: string; createdAt: string; message: string }>(
    '/block-reviews',
    { email },
  );
  return r.data;
}

// Admin: list appeals, then approve (unblock) or reject them.
export async function getBlockReviews(status?: string): Promise<BlockReviewItem[]> {
  const r = await api.get<BlockReviewItem[]>('/admin/block-reviews', {
    params: status ? { status } : {},
  });
  return r.data;
}

export async function unblockBlockReview(id: string): Promise<BlockReviewItem> {
  const r = await api.patch<BlockReviewItem>(`/admin/block-reviews/${id}/unblock`);
  return r.data;
}

export async function rejectBlockReview(id: string): Promise<BlockReviewItem> {
  const r = await api.patch<BlockReviewItem>(`/admin/block-reviews/${id}/reject`);
  return r.data;
}
