import axios from 'axios';

// withCredentials lets the browser send the login cookie to the backend.
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:3000',
  withCredentials: true,
});

// If sign-in failed because the account is blocked, the backend sends extra details so the
// login page can show the block-review popup instead of a plain error message.
export function blockedLoginInfo(
  e: unknown,
): { reviewStatus: 'none' | 'pending' | 'rejected' } | null {
  if (!axios.isAxiosError(e)) return null;
  const data = e.response?.data;
  if (e.response?.status !== 403 || !data?.blocked) return null;
  const status = data.reviewStatus;
  return {
    reviewStatus: status === 'pending' || status === 'rejected' ? status : 'none',
  };
}

// Turns an API error into a readable message.
export function errorMessage(e: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError(e)) {
    const msg = e.response?.data?.message;
    if (Array.isArray(msg)) return msg.join(', ');
    if (typeof msg === 'string') return msg;
    if (!e.response) return 'Cannot reach the server. Is the backend running?';
  }
  return fallback;
}
