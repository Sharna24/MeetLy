-- Badge requests offered by admins based on user activity (comments, chats, posts).
-- Dev/test environments use TypeORM synchronize; run this file for production databases.
--   psql "$DATABASE_URL" -f migrations/20261221_badge_requests.sql

BEGIN;

CREATE TABLE IF NOT EXISTS badge_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "awardedById" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
  title varchar(80) NOT NULL,
  category varchar(30) NOT NULL DEFAULT 'custom',
  reason varchar(300) NULL,
  status varchar(20) NOT NULL DEFAULT 'pending',
  "respondedAt" timestamptz NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "IDX_badge_requests_user_status_created"
  ON badge_requests ("userId", status, "createdAt");
CREATE INDEX IF NOT EXISTS "IDX_badge_requests_status_created"
  ON badge_requests (status, "createdAt");

COMMIT;
