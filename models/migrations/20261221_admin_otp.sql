-- Admin sign-in codes (emailed 6-digit codes).
-- Dev/test use TypeORM synchronize; run this for production:
--   psql "$DATABASE_URL" -f migrations/20261221_admin_otp.sql
-- Safe to run more than once.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS admin_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "codeHash" varchar(64) NOT NULL,
  "expiresAt" timestamptz NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  "usedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "IDX_admin_otps_user_time" ON admin_otps ("userId", "createdAt");
COMMIT;
