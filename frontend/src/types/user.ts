export interface User {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: 'student' | 'faculty' | 'admin';
  phone?: string | null; // optional, shown only to trusted friends during an SOS alert
  isVerified: boolean;
  department: string | null;
  studentId: string | null;
  officeRoom?: string | null;
  bio: string | null;
  profileComplete: boolean;
  status?: 'active' | 'blocked';
  ghostMode?: boolean;
  adminVerified?: boolean; // an admin who has entered the emailed code
  badgeTitle?: string | null;
}