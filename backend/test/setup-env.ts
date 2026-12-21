// Runs before every test file. The old suites log in as admin with Google only, so the emailed code is switched off here.
// The admin-otp suite switches it back on for itself.
process.env.ADMIN_OTP_REQUIRED = 'false';
