-- Applies migration 0060 (MCCIA People: several check-ins and check-outs a day) to the live database, by hand. Paste the whole file into the
-- SQL Editor of the database production uses (DB_DRIVER "pg" in Vercel = Supabase, otherwise Neon; the database DATABASE_URL points to) and
-- run it. The code is safe either way: until this table exists, MCCIA People keeps one check-in and one check-out a day; once it exists,
-- "Check In again" appears after a check-out (within a minute, no redeploy).
--
-- Additive only, and safe to run more than once:
--   - one new table, att_sessions: each check-in → check-out of a day (the day's att_attendance row stays the summary: first check-in, last
--     check-out, total hours). Linked to its day (deleted with it). At most one open session per day (partial unique index).
--   - No existing table, row or column is changed.
--
-- To undo it (forgets the separate sessions; each day keeps its first check-in, last check-out and total hours):
--   DROP TABLE IF EXISTS att_sessions;
--   DELETE FROM drizzle.__drizzle_migrations WHERE hash = '7edc1ac6c7e087052d94dae0a4cc4976d3e386461d173dec2f2a47ac0db84849';

BEGIN;

CREATE TABLE IF NOT EXISTS "att_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attendance_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"date" date NOT NULL,
	"check_in_time" timestamp with time zone NOT NULL,
	"check_out_time" timestamp with time zone,
	"in_method" "att_check_in_method",
	"in_place" "att_punch_place",
	"in_lat" double precision,
	"in_lng" double precision,
	"in_ip" text,
	"in_accuracy_m" double precision,
	"in_distance_m" integer,
	"in_area" text,
	"out_method" "att_check_in_method",
	"out_place" "att_punch_place",
	"out_lat" double precision,
	"out_lng" double precision,
	"out_ip" text,
	"out_accuracy_m" double precision,
	"out_distance_m" integer,
	"out_area" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'att_sessions_attendance_id_att_attendance_id_fk') THEN
    ALTER TABLE "att_sessions" ADD CONSTRAINT "att_sessions_attendance_id_att_attendance_id_fk" FOREIGN KEY ("attendance_id") REFERENCES "public"."att_attendance"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "att_sessions_attendance_idx" ON "att_sessions" USING btree ("attendance_id");
CREATE INDEX IF NOT EXISTS "att_sessions_user_date_idx" ON "att_sessions" USING btree ("user_id","date");
CREATE UNIQUE INDEX IF NOT EXISTS "att_sessions_one_open_uq" ON "att_sessions" USING btree ("attendance_id") WHERE "att_sessions"."check_out_time" is null;

-- Records the migration as applied, so drizzle-kit migrate never runs it again.
CREATE SCHEMA IF NOT EXISTS drizzle;
CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint);
INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
SELECT '7edc1ac6c7e087052d94dae0a4cc4976d3e386461d173dec2f2a47ac0db84849', 1796385941555
WHERE NOT EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '7edc1ac6c7e087052d94dae0a4cc4976d3e386461d173dec2f2a47ac0db84849');

COMMIT;

-- Afterwards this should return 1, 1, 3 and 1:
-- SELECT (SELECT count(*) FROM information_schema.tables WHERE table_name = 'att_sessions') AS new_table,
--        (SELECT count(*) FROM pg_constraint WHERE conname = 'att_sessions_attendance_id_att_attendance_id_fk') AS link,
--        (SELECT count(*) FROM pg_indexes WHERE tablename = 'att_sessions' AND indexname LIKE 'att_sessions_%') AS indexes,
--        (SELECT count(*) FROM drizzle.__drizzle_migrations WHERE hash = '7edc1ac6c7e087052d94dae0a4cc4976d3e386461d173dec2f2a47ac0db84849') AS recorded;
