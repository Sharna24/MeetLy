-- Ghost Mode (user-controlled privacy) production migration.
-- Dev/test environments use TypeORM synchronize; run this file for production databases:
--   psql "$DATABASE_URL" -f migrations/20261221_ghost_mode.sql
-- Safe to run more than once.
--
-- Ghost Mode hides a user's free slots, blocks incoming pokes/counter-proposals and
-- hides their shared routine. The account stays active (unlike a block or suspension).
-- The feature code lives in UsersService.isGhostMode() and is checked by
-- AvailabilityService, PokesService and VisibilityService.

BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS "ghostMode" boolean NOT NULL DEFAULT false;

-- Existing users are visible by default, so no backfill is needed.

COMMIT;
