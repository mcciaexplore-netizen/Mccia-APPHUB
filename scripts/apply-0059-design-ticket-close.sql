-- Applies migration 0059 (Design Admin: closing tickets and re-ticketing) to the live database, by hand. Paste the whole file into the SQL
-- Editor of the database production uses (DB_DRIVER "pg" in Vercel = Supabase, otherwise Neon; the database DATABASE_URL points to) and run
-- it BEFORE the code on feat/design-ticket-close is deployed (the ticket pages read the new columns, so the code must not go first).
--
-- Additive only, and safe to run more than once:
--   - design_tickets gains six columns, all with defaults or nullable: status_detail ('open' for every existing ticket; a CHECK keeps it to
--     open / in_progress / reviewed / closed / closed_without_review), closed_at, closed_by (a hub user id, no foreign key, as everywhere in
--     DesignDesk), close_note (''), parent_ticket_id (the closed ticket a re-ticket reopens; foreign key to design_tickets, set to null if
--     that ticket is deleted) and reticket_number (0; 1 for DF-0008R, 2 for DF-0008R2 ...), plus an index on parent_ticket_id.
--   - No existing row or column is changed, and the code running in production today never mentions them, so it keeps working, and so
--     does Instant Rollback.
--
-- To undo it (this forgets who closed which ticket, the close notes and which ticket a re-ticket came from; the re-tickets stay as tickets):
--   ALTER TABLE design_tickets DROP CONSTRAINT IF EXISTS design_tickets_status_detail_check;
--   ALTER TABLE design_tickets DROP CONSTRAINT IF EXISTS design_tickets_parent_ticket_id_design_tickets_id_fk;
--   DROP INDEX IF EXISTS design_tickets_parent_ticket_idx;
--   ALTER TABLE design_tickets DROP COLUMN IF EXISTS status_detail, DROP COLUMN IF EXISTS closed_at, DROP COLUMN IF EXISTS closed_by,
--     DROP COLUMN IF EXISTS close_note, DROP COLUMN IF EXISTS parent_ticket_id, DROP COLUMN IF EXISTS reticket_number;
--   DELETE FROM drizzle.__drizzle_migrations WHERE hash = '0b3cba9caddfe4dac9f1ec46e835a020c7a3d19778934376f12bab623587dfc0';

BEGIN;

ALTER TABLE "design_tickets" ADD COLUMN IF NOT EXISTS "status_detail" text DEFAULT 'open';
ALTER TABLE "design_tickets" ADD COLUMN IF NOT EXISTS "closed_at" timestamp with time zone;
ALTER TABLE "design_tickets" ADD COLUMN IF NOT EXISTS "closed_by" uuid;
ALTER TABLE "design_tickets" ADD COLUMN IF NOT EXISTS "close_note" text DEFAULT '';
ALTER TABLE "design_tickets" ADD COLUMN IF NOT EXISTS "parent_ticket_id" uuid;
ALTER TABLE "design_tickets" ADD COLUMN IF NOT EXISTS "reticket_number" integer DEFAULT 0;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'design_tickets_parent_ticket_id_design_tickets_id_fk') THEN
    ALTER TABLE "design_tickets" ADD CONSTRAINT "design_tickets_parent_ticket_id_design_tickets_id_fk" FOREIGN KEY ("parent_ticket_id") REFERENCES "public"."design_tickets"("id") ON DELETE set null ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'design_tickets_status_detail_check') THEN
    ALTER TABLE "design_tickets" ADD CONSTRAINT "design_tickets_status_detail_check" CHECK ("design_tickets"."status_detail" IN ('open', 'in_progress', 'reviewed', 'closed', 'closed_without_review'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "design_tickets_parent_ticket_idx" ON "design_tickets" USING btree ("parent_ticket_id");

-- Records the migration as applied, so drizzle-kit migrate never runs it again.
CREATE SCHEMA IF NOT EXISTS drizzle;
CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint);
INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
SELECT '0b3cba9caddfe4dac9f1ec46e835a020c7a3d19778934376f12bab623587dfc0', 1796371270704
WHERE NOT EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '0b3cba9caddfe4dac9f1ec46e835a020c7a3d19778934376f12bab623587dfc0');

COMMIT;

-- Afterwards this should return 6, 2, 1 and 1:
-- SELECT (SELECT count(*) FROM information_schema.columns WHERE table_name = 'design_tickets'
--           AND column_name IN ('status_detail', 'closed_at', 'closed_by', 'close_note', 'parent_ticket_id', 'reticket_number')) AS new_columns,
--        (SELECT count(*) FROM pg_constraint WHERE conname IN ('design_tickets_parent_ticket_id_design_tickets_id_fk', 'design_tickets_status_detail_check')) AS constraints,
--        (SELECT count(*) FROM pg_indexes WHERE indexname = 'design_tickets_parent_ticket_idx') AS parent_index,
--        (SELECT count(*) FROM drizzle.__drizzle_migrations WHERE hash = '0b3cba9caddfe4dac9f1ec46e835a020c7a3d19778934376f12bab623587dfc0') AS recorded;
