// Settings for the admin sign-in code (the 6-digit code emailed to an admin).
export const OTP_DIGITS = 6;
export const OTP_TTL_MIN = 10; // a code works for 10 minutes
export const OTP_MAX_ATTEMPTS = 5; // wrong tries before a code is dead
export const OTP_MAX_REQUESTS = 3; // codes an admin may ask for ...
export const OTP_WINDOW_MIN = 10; // ... within this many minutes
export const ADMIN_SESSION = '8h'; // how long a verified admin session lasts

// On by default. Only the automatic tests switch it off (ADMIN_OTP_REQUIRED=false) so that old test suites keep working.
export function adminOtpRequired(): boolean {
  return (process.env.ADMIN_OTP_REQUIRED ?? 'true').trim().toLowerCase() !== 'false';
}
