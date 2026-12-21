import { BlockedUserRow, BlockResult } from '../../../models/types/reports';
import { api } from './api';

// Something about my block list changed; the Blocked users section listens and refreshes.
export const BLOCKS_CHANGED = 'blocks-changed';
export const announceBlocks = () => window.dispatchEvent(new Event(BLOCKS_CHANGED));

// Everyone I have blocked (Settings -> Blocked users).
export async function getBlockedUsers(): Promise<BlockedUserRow[]> {
  const { data } = await api.get<BlockedUserRow[]>('/blocks');
  return data;
}

// Manually block a user (from "Do you also want to block ...?"). Never called automatically.
export async function blockUser(userId: string): Promise<BlockResult> {
  const { data } = await api.post<BlockResult>('/blocks', { userId });
  announceBlocks();
  return data;
}

export async function unblockUser(userId: string): Promise<void> {
  await api.delete(`/blocks/${userId}`);
  announceBlocks();
}
