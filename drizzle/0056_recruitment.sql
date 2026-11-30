CREATE TYPE "public"."rec_candidate_status" AS ENUM('new', 'screening', 'shortlisted', 'interview', 'offer', 'hired', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."rec_interview_outcome" AS ENUM('pass', 'fail', 'hold');--> statement-breakpoint
CREATE TYPE "public"."rec_interview_status" AS ENUM('scheduled', 'completed', 'cancelled', 'no_show');--> statement-breakpoint
CREATE TYPE "public"."rec_job_status" AS ENUM('draft', 'open', 'closed', 'on_hold');--> statement-breakpoint
CREATE TYPE "public"."rec_job_type" AS ENUM('full_time', 'part_time', 'contract', 'internship');--> statement-breakpoint
CREATE TYPE "public"."rec_offer_status" AS ENUM('draft', 'sent', 'accepted', 'rejected', 'expired');--> statement-breakpoint
CREATE TABLE "rec_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_id" uuid,
	"job_id" uuid,
	"department_id" uuid,
	"actor_id" uuid,
	"actor_name" text,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text NOT NULL,
	"resume_url" text,
	"resume_name" text,
	"resume_mime" text,
	"linkedin_url" text,
	"experience_years" integer,
	"current_company" text,
	"form_id" uuid,
	"job_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"responses" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ai_score" integer,
	"ai_summary" text,
	"ai_strengths" jsonb,
	"ai_gaps" jsonb,
	"ai_recommendation" text,
	"ai_screened_at" timestamp with time zone,
	"ai_error" text,
	"status" "rec_candidate_status" DEFAULT 'new' NOT NULL,
	"status_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_internal" boolean DEFAULT false NOT NULL,
	"applicant_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"head_user_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_dept_admins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"department_id" uuid,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_forms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"job_id" uuid,
	"fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"public_token" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_interviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"round_number" integer DEFAULT 1 NOT NULL,
	"round_name" text NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"duration_minutes" integer DEFAULT 60 NOT NULL,
	"interviewer_id" uuid NOT NULL,
	"location" text,
	"meeting_link" text,
	"notes" text,
	"status" "rec_interview_status" DEFAULT 'scheduled' NOT NULL,
	"feedback" text,
	"rating" integer,
	"outcome" "rec_interview_outcome",
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"department_id" uuid NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"requirements" text DEFAULT '' NOT NULL,
	"vacancies" integer DEFAULT 1 NOT NULL,
	"job_type" "rec_job_type" DEFAULT 'full_time' NOT NULL,
	"status" "rec_job_status" DEFAULT 'draft' NOT NULL,
	"interview_rounds" integer DEFAULT 1 NOT NULL,
	"round_names" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"salary" numeric(14, 2) NOT NULL,
	"joining_date" date NOT NULL,
	"offer_letter_url" text,
	"status" "rec_offer_status" DEFAULT 'draft' NOT NULL,
	"expires_at" date NOT NULL,
	"notes" text,
	"response_token" text NOT NULL,
	"candidate_address" text,
	"sent_at" timestamp with time zone,
	"responded_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rec_activity" ADD CONSTRAINT "rec_activity_candidate_id_rec_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."rec_candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD CONSTRAINT "rec_candidates_form_id_rec_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."rec_forms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD CONSTRAINT "rec_candidates_job_id_rec_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."rec_jobs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD CONSTRAINT "rec_candidates_department_id_rec_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."rec_departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_dept_admins" ADD CONSTRAINT "rec_dept_admins_department_id_rec_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."rec_departments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_forms" ADD CONSTRAINT "rec_forms_job_id_rec_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."rec_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_interviews" ADD CONSTRAINT "rec_interviews_candidate_id_rec_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."rec_candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_interviews" ADD CONSTRAINT "rec_interviews_job_id_rec_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."rec_jobs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_jobs" ADD CONSTRAINT "rec_jobs_department_id_rec_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."rec_departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_offers" ADD CONSTRAINT "rec_offers_candidate_id_rec_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."rec_candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_offers" ADD CONSTRAINT "rec_offers_job_id_rec_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."rec_jobs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_offers" ADD CONSTRAINT "rec_offers_department_id_rec_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."rec_departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rec_activity_candidate_idx" ON "rec_activity" USING btree ("candidate_id","created_at");--> statement-breakpoint
CREATE INDEX "rec_activity_created_idx" ON "rec_activity" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "rec_activity_department_idx" ON "rec_activity" USING btree ("department_id","created_at");--> statement-breakpoint
CREATE INDEX "rec_candidates_job_idx" ON "rec_candidates" USING btree ("job_id","status");--> statement-breakpoint
CREATE INDEX "rec_candidates_department_idx" ON "rec_candidates" USING btree ("department_id","created_at");--> statement-breakpoint
CREATE INDEX "rec_candidates_status_idx" ON "rec_candidates" USING btree ("status");--> statement-breakpoint
CREATE INDEX "rec_candidates_applicant_idx" ON "rec_candidates" USING btree ("applicant_user_id");--> statement-breakpoint
CREATE INDEX "rec_candidates_email_idx" ON "rec_candidates" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "rec_departments_name_uq" ON "rec_departments" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "rec_dept_admins_user_idx" ON "rec_dept_admins" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rec_dept_admins_dept_uq" ON "rec_dept_admins" USING btree ("user_id","department_id") WHERE "rec_dept_admins"."department_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "rec_dept_admins_global_uq" ON "rec_dept_admins" USING btree ("user_id") WHERE "rec_dept_admins"."department_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "rec_forms_public_token_uq" ON "rec_forms" USING btree ("public_token");--> statement-breakpoint
CREATE INDEX "rec_forms_job_idx" ON "rec_forms" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "rec_interviews_candidate_idx" ON "rec_interviews" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "rec_interviews_scheduled_idx" ON "rec_interviews" USING btree ("scheduled_at");--> statement-breakpoint
CREATE INDEX "rec_interviews_interviewer_idx" ON "rec_interviews" USING btree ("interviewer_id","scheduled_at");--> statement-breakpoint
CREATE INDEX "rec_jobs_department_idx" ON "rec_jobs" USING btree ("department_id","status");--> statement-breakpoint
CREATE INDEX "rec_jobs_status_idx" ON "rec_jobs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "rec_offers_candidate_idx" ON "rec_offers" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "rec_offers_status_idx" ON "rec_offers" USING btree ("status","department_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rec_offers_token_uq" ON "rec_offers" USING btree ("response_token");--> statement-breakpoint
INSERT INTO "rec_departments" ("name", "description") VALUES
  ('AI Studio', 'Applied AI Studio'), ('ERU', 'Economic Research Unit'), ('Data', 'Data team'), ('CBP', 'Capacity Building Programmes'), ('Membership', 'Membership team')
ON CONFLICT DO NOTHING;
