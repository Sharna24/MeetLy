-- Faculty directory metadata and imported class/consultation schedules.
-- Apply this to production databases before running the faculty import script.
-- Safe to run more than once.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS faculty_profiles (
  initial varchar(20) PRIMARY KEY,
  name varchar(120) NULL,
  designation varchar(120) NULL,
  department varchar(100) NULL,
  email varchar(180) NULL,
  "officeRoom" varchar(60) NULL,
  notes varchar(500) NULL,
  source varchar(30) NOT NULL DEFAULT 'bracu_pdf',
  "updatedAt" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS faculty_schedule_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  semester varchar(40) NOT NULL,
  initial varchar(20) NOT NULL,
  "courseCode" varchar(20) NOT NULL,
  section varchar(20) NULL,
  room varchar(30) NULL,
  type varchar(20) NOT NULL DEFAULT 'class',
  "dayOfWeek" varchar(3) NOT NULL,
  "startMin" integer NOT NULL,
  "endMin" integer NOT NULL,
  source varchar(30) NOT NULL DEFAULT 'bracu_pdf',
  "createdAt" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "IDX_faculty_schedule_semester_initial_day"
  ON faculty_schedule_entries (semester, initial, "dayOfWeek");

COMMIT;
