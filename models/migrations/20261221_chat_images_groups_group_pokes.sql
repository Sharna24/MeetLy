-- Chat pictures (F9), group chat and group pokes (F18).
-- Dev/test environments use TypeORM synchronize; run this file for production databases.
--   psql "$DATABASE_URL" -f migrations/20261221_chat_images_groups_group_pokes.sql
-- Safe to run more than once.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------ chat pictures (F9)
ALTER TABLE messages ADD COLUMN IF NOT EXISTS "hasImage" boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS message_images (
  "messageId" uuid PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  image bytea NOT NULL                       -- already cleaned: no EXIF, no GPS
);

-- ------------------------------------------------------------ group chat (F18)
CREATE TABLE IF NOT EXISTS chat_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(40) NOT NULL,
  "ownerId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "groupId" uuid NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "joinedAt" timestamptz NOT NULL DEFAULT now(),
  "lastReadAt" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "IDX_group_members_group_user" ON chat_group_members ("groupId", "userId");
CREATE INDEX IF NOT EXISTS "IDX_group_members_user" ON chat_group_members ("userId");

CREATE TABLE IF NOT EXISTS group_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "groupId" uuid NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
  "senderId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "IDX_group_messages_group_time" ON group_messages ("groupId", "createdAt");

-- ------------------------------------------------------------ group pokes (F18)
CREATE TABLE IF NOT EXISTS group_pokes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organizerId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  motive varchar(140) NOT NULL,
  date date NOT NULL,
  "startMin" integer NOT NULL,
  "endMin" integer NOT NULL,
  status varchar NOT NULL DEFAULT 'open',    -- open | confirmed | cancelled
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "IDX_group_pokes_organizer" ON group_pokes ("organizerId", "createdAt");

CREATE TABLE IF NOT EXISTS group_poke_invitees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "pokeId" uuid NOT NULL REFERENCES group_pokes(id) ON DELETE CASCADE,
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answer varchar NOT NULL DEFAULT 'pending', -- pending | yes | no | suggest
  note varchar(200) NULL,
  "suggestDate" date NULL,
  "suggestStartMin" integer NULL,
  "suggestEndMin" integer NULL,
  "respondedAt" timestamptz NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "IDX_group_poke_invitees_poke_user" ON group_poke_invitees ("pokeId", "userId");
CREATE INDEX IF NOT EXISTS "IDX_group_poke_invitees_user" ON group_poke_invitees ("userId");

COMMIT;
