-- Posts, instants, likes and comments (R10, R17) and routine sharing (R4).
-- Dev/test environments use TypeORM synchronize; run this file for production databases.
--   psql "$DATABASE_URL" -f migrations/20261221_posts_and_routine_sharing.sql
-- Safe to run more than once. The report evidence columns in 20261221_trust_safety.sql
-- can point at posts.id for reported posts.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------ users: routine sharing (R4)
ALTER TABLE users ADD COLUMN IF NOT EXISTS "routineVisibility" varchar NOT NULL DEFAULT 'friends'; -- friends | selected | nobody
ALTER TABLE users ADD COLUMN IF NOT EXISTS "routineDetail" varchar NOT NULL DEFAULT 'busy';        -- busy | details
ALTER TABLE users ADD COLUMN IF NOT EXISTS "routineSharedWith" text NULL;                          -- JSON list of friend ids

-- --------------------------------------------------------------- posts and instants (R10)
CREATE TABLE IF NOT EXISTS posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "authorId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind varchar NOT NULL DEFAULT 'post',  -- post | instant
  body text NULL,
  image bytea NULL,                      -- already cleaned: no EXIF, no GPS
  "hasImage" boolean NOT NULL DEFAULT false,
  "expiresAt" timestamptz NULL,          -- instants only (24 hours after posting)
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "IDX_posts_author_time" ON posts ("authorId", "createdAt");

-- ------------------------------------------------------------- likes and comments (R17)
CREATE TABLE IF NOT EXISTS post_likes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "postId" uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "createdAt" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "IDX_post_likes_post_user" ON post_likes ("postId", "userId");

CREATE TABLE IF NOT EXISTS post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "postId" uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  "authorId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "IDX_post_comments_post_time" ON post_comments ("postId", "createdAt");

COMMIT;
