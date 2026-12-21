-- Separate admin notifications into their own table so user profiles never receive
-- admin alerts and mark-read/clear-read actions stay completely isolated.
-- Dev/test environments use TypeORM synchronize; run this file for production databases.
--   psql "$DATABASE_URL" -f migrations/20261221_separate_admin_notifications.sql

BEGIN;

CREATE TABLE IF NOT EXISTS admin_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "actorId" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
  type varchar(30) NOT NULL,
  message varchar(240) NOT NULL,
  link varchar(100) NOT NULL,
  "readAt" timestamptz NULL,
  "createdAt" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "IDX_admin_notifications_user_read"
  ON admin_notifications ("userId", "readAt");
CREATE INDEX IF NOT EXISTS "IDX_admin_notifications_user_created"
  ON admin_notifications ("userId", "createdAt");

-- Move any previously mixed admin alerts out of the user notifications table.
INSERT INTO admin_notifications (id, "userId", "actorId", type, message, link, "readAt", "createdAt")
SELECT id, "userId", "actorId", type, message, link, "readAt", "createdAt"
FROM notifications
WHERE type IN ('task_assigned', 'task_due_soon', 'task_overdue', 'report_received')
ON CONFLICT (id) DO NOTHING;

DELETE FROM notifications
WHERE type IN ('task_assigned', 'task_due_soon', 'task_overdue', 'report_received');

COMMIT;
