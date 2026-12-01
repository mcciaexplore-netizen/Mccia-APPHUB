CREATE TYPE "public"."rec_meeting_type" AS ENUM('google_meet', 'other', 'in_person');--> statement-breakpoint
ALTER TABLE "rec_interviews" ADD COLUMN "meeting_type" "rec_meeting_type" DEFAULT 'in_person' NOT NULL;--> statement-breakpoint
ALTER TABLE "rec_interviews" ADD COLUMN "google_meet_link" text;--> statement-breakpoint
ALTER TABLE "rec_interviews" ADD COLUMN "google_event_id" text;--> statement-breakpoint
ALTER TABLE "rec_interviews" ADD COLUMN "google_event_link" text;--> statement-breakpoint
ALTER TABLE "rec_interviews" ADD COLUMN "calendar_token" text;--> statement-breakpoint
ALTER TABLE "rec_interviews" ADD COLUMN "calendar_sequence" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "rec_interviews_calendar_token_uq" ON "rec_interviews" USING btree ("calendar_token");--> statement-breakpoint
UPDATE "rec_interviews" SET "meeting_type" = 'other' WHERE "meeting_link" IS NOT NULL AND ("location" IS NULL OR "location" = '');