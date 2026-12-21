import { User } from '../../../models/types/user';
import { api } from './api';

export interface OtpRequested {
  sentTo: string; // the email address with part of it hidden
  expiresInMinutes: number;
  codeRequired: boolean; // does the server also want the shared secret code?
}

// Step 2: email a 6-digit code to the signed-in admin.
export async function requestAdminOtp() {
  return (await api.post<OtpRequested>('/auth/admin/request-otp')).data;
}

// Step 3: check the code. The right one opens an admin session.
export async function verifyAdminOtp(otp: string, code?: string) {
  return (await api.post<User>('/auth/admin/verify-otp', { otp, code: code || undefined })).data;
}
