-- Trust & Safety migration: reporting evidence snapshots, manual blocks, moderation
-- warnings, audit log, and suspension fields.
-- (Posts / feed / comments / reactions are owned by the feed module and are not part of
-- this migration. The post evidence columns below are ready for that integration.)
-- Dev/test environments use TypeORM synchronize; run this file for production databases.
--   psql "$DATABASE_URL" -f migrations/20261221_trust_safety.sql

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------- users: suspension info
ALTER TABLE users ADD COLUMN IF NOT EXISTS "suspendedAt" timestamptz NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS "suspendedUntil" timestamptz NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS "suspensionReason" varchar NULL;

-- ------------------------------------------------------- reports: workflow + item target
ALTER TABLE reports ADD COLUMN IF NOT EXISTS "validatedStatus" varchar NOT NULL DEFAULT 'pending';
ALTER TABLE reports ADD COLUMN IF NOT EXISTS "itemType" varchar(20) NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS "itemId" varchar NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS "actionTaken" varchar(20) NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS "resolvedAt" timestamptz NULL;

-- Backfill the new workflow status from the legacy status column for old rows.
UPDATE reports
SET "validatedStatus" = CASE
  WHEN status = 'dismissed' THEN 'dismissed'
  WHEN status IN ('warned', 'blocked') THEN 'resolved'
  ELSE COALESCE("validatedStatus", 'pending')
END
WHERE "validatedStatus" = 'pending' AND status IN ('dismissed', 'warned', 'blocked');

CREATE INDEX IF NOT EXISTS "IDX_reports_validated_status_created"
  ON reports ("validatedStatus", "createdAt");
CREATE INDEX IF NOT EXISTS "IDX_reports_reporter_item"
  ON reports ("reporterId", "itemType", "itemId");

-- ------------------------------------------------------------------------ manual blocks
CREATE TABLE IF NOT EXISTS blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "blockerId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "blockedId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "CHK_blocks_not_self" CHECK ("blockerId" <> "blockedId")
);
CREATE UNIQUE INDEX IF NOT EXISTS "IDX_blocks_blocker_blocked" ON blocks ("blockerId", "blockedId");
CREATE INDEX IF NOT EXISTS "IDX_blocks_blocked" ON blocks ("blockedId");

-- ------------------------------------------------------ evidence snapshots (read-only API)
CREATE TABLE IF NOT EXISTS report_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "reportId" uuid NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  "itemType" varchar(20) NOT NULL,
  "originalItemId" varchar NOT NULL,
  "senderId" uuid NULL,
  "receiverId" uuid NULL,
  "senderLabel" varchar NULL,
  "receiverLabel" varchar NULL,
  "textContent" text NULL,
  "imageUrl" varchar NULL,
  "evidenceImageFile" varchar NULL,
  metadata jsonb NULL,
  "originalCreatedAt" timestamptz NOT NULL,
  "capturedAt" timestamptz NOT NULL DEFAULT now(),
  "isContext" boolean NOT NULL DEFAULT false,
  "contextDirection" varchar(10) NULL,
  "contextIndex" integer NULL
);
CREATE INDEX IF NOT EXISTS "IDX_report_evidence_report_context"
  ON report_evidence ("reportId", "isContext", "originalCreatedAt");
CREATE INDEX IF NOT EXISTS "IDX_report_evidence_image_file"
  ON report_evidence ("evidenceImageFile");

-- ------------------------------------------------------------ moderation warnings
CREATE TABLE IF NOT EXISTS warnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "reportId" uuid NULL REFERENCES reports(id) ON DELETE SET NULL,
  "adminId" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
  category varchar NOT NULL,
  message text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "IDX_warnings_user_created" ON warnings ("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "IDX_warnings_report" ON warnings ("reportId");

-- ------------------------------------------------------------------- admin audit trail
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "adminId" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
  "reportId" uuid NULL REFERENCES reports(id) ON DELETE SET NULL,
  action varchar(60) NOT NULL,
  details text NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "IDX_admin_audit_report_created" ON admin_audit_logs ("reportId", "createdAt");
CREATE INDEX IF NOT EXISTS "IDX_admin_audit_admin_created" ON admin_audit_logs ("adminId", "createdAt");

COMMIT;
