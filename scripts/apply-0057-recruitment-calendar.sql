-- Applies migration 0057 (Recruitment interviews: meeting type, Google Calendar / Meet fields, "Add to Calendar" link) to the live database,
-- by hand. Paste the whole file into the SQL Editor of the database production uses (Supabase) and run it BEFORE the code on
-- feat/recruitment-calendar is deployed. It needs migration 0056 first (scripts/apply-0056-recruitment.sql).
--
-- Safe to run more than once, and it changes no existing value except one: interviews that have a meeting link and no location become
-- meeting type "other" (online); every other existing interview is "in_person". New columns only on rec_interviews; no hub table is touched.
-- The code running in production today never reads these columns, so it keeps working, and so does Instant Rollback.
--
-- To undo it:
--   BEGIN;
--   DROP INDEX IF EXISTS rec_interviews_calendar_token_uq;
--   ALTER TABLE rec_interviews DROP COLUMN IF EXISTS meeting_type, DROP COLUMN IF EXISTS google_meet_link, DROP COLUMN IF EXISTS google_event_id,
--     DROP COLUMN IF EXISTS google_event_link, DROP COLUMN IF EXISTS calendar_token, DROP COLUMN IF EXISTS calendar_sequence;
--   DROP TYPE IF EXISTS rec_meeting_type;
--   DELETE FROM drizzle.__drizzle_migrations WHERE hash = '7679bc76caf692094313215bf9c95bb33e0afd2b7b321a939a4a9821a8eb3bec';
--   COMMIT;

BEGIN;

DO $$ BEGIN
  CREATE TYPE "public"."rec_meeting_type" AS ENUM('google_meet', 'other', 'in_person');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "rec_interviews" ADD COLUMN IF NOT EXISTS "meeting_type" "rec_meeting_type" DEFAULT 'in_person' NOT NULL;

ALTER TABLE "rec_interviews" ADD COLUMN IF NOT EXISTS "google_meet_link" text;

ALTER TABLE "rec_interviews" ADD COLUMN IF NOT EXISTS "google_event_id" text;

ALTER TABLE "rec_interviews" ADD COLUMN IF NOT EXISTS "google_event_link" text;

ALTER TABLE "rec_interviews" ADD COLUMN IF NOT EXISTS "calendar_token" text;

ALTER TABLE "rec_interviews" ADD COLUMN IF NOT EXISTS "calendar_sequence" integer DEFAULT 0 NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "rec_interviews_calendar_token_uq" ON "rec_interviews" USING btree ("calendar_token");

UPDATE "rec_interviews" SET "meeting_type" = 'other' WHERE "meeting_link" IS NOT NULL AND ("location" IS NULL OR "location" = '');

-- Records the migration as applied, so drizzle-kit migrate never runs it again.
CREATE SCHEMA IF NOT EXISTS drizzle;
CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint);
INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
SELECT '7679bc76caf692094313215bf9c95bb33e0afd2b7b321a939a4a9821a8eb3bec', 1796107658228
WHERE NOT EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '7679bc76caf692094313215bf9c95bb33e0afd2b7b321a939a4a9821a8eb3bec');

COMMIT;

-- Afterwards this should return 6 (the new columns):
-- SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'rec_interviews'
--   AND column_name IN ('meeting_type', 'google_meet_link', 'google_event_id', 'google_event_link', 'calendar_token', 'calendar_sequence');
