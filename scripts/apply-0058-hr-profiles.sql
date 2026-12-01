-- Applies migration 0058 (HR employee profiles: /hr-admin/employees) to the live database, by hand. Paste the whole file into the SQL
-- Editor of the database production uses (Supabase) and run it BEFORE setting HR_PROFILES_ENABLED=true.
--
-- Safe to run more than once. It only CREATES: 15 new hr_ tables and 7 enum types. No existing table or value is changed (the new
-- tables point at users.id). The code running in production today never reads them, so it keeps working, and so does Instant Rollback.
--
-- To undo it (deletes every HR profile record):
--   BEGIN;
--   DROP TABLE IF EXISTS hr_assets, hr_audit_trail, hr_consultant_details, hr_documents, hr_employee_bank, hr_employee_education, hr_employee_employment, hr_employee_identity, hr_employee_personal, hr_employee_salary, hr_employee_salary_history, hr_exit_details, hr_intern_details, hr_performance_reviews, hr_training;
--   DROP TYPE IF EXISTS hr_asset_status, hr_doc_category, hr_employment_status, hr_employment_type, hr_review_kind, hr_salary_change_kind, hr_training_status;
--   DELETE FROM drizzle.__drizzle_migrations WHERE hash = '28b7f23af414b3b3df91e03d96fc868216e29ce60d9b0253d73222300c1e66bb';
--   COMMIT;

BEGIN;

DO $$ BEGIN
  CREATE TYPE "public"."hr_asset_status" AS ENUM('allocated', 'returned', 'lost', 'damaged');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."hr_doc_category" AS ENUM('identity', 'educational', 'employment', 'financial', 'other');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."hr_employment_status" AS ENUM('active', 'probation', 'notice_period', 'exited', 'inactive');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."hr_employment_type" AS ENUM('employee', 'intern', 'consultant', 'contract');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."hr_review_kind" AS ENUM('summary', 'review', 'appraisal', 'promotion');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."hr_salary_change_kind" AS ENUM('revision', 'increment');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."hr_training_status" AS ENUM('planned', 'in_progress', 'completed', 'dropped');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "hr_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"asset_type" text NOT NULL,
	"name" text NOT NULL,
	"serial_number" text DEFAULT '' NOT NULL,
	"allocated_on" date,
	"returned_on" date,
	"condition" text DEFAULT '' NOT NULL,
	"status" "hr_asset_status" DEFAULT 'allocated' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_audit_trail" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"section" text NOT NULL,
	"action" text NOT NULL,
	"summary" text NOT NULL,
	"changes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"actor_name" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_consultant_details" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"category" "hr_doc_category" DEFAULT 'other' NOT NULL,
	"section" text DEFAULT 'documents' NOT NULL,
	"name" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"storage_key" text NOT NULL,
	"period" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_documents_storage_key_unique" UNIQUE("storage_key")
);

CREATE TABLE IF NOT EXISTS "hr_employee_bank" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"data_enc" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_employee_education" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_employee_employment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"employment_type" "hr_employment_type" DEFAULT 'employee' NOT NULL,
	"employment_status" "hr_employment_status" DEFAULT 'active' NOT NULL,
	"joining_date" date,
	"end_date" date,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_employee_identity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"data_enc" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_employee_personal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_employee_salary" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_employee_salary_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"kind" "hr_salary_change_kind" NOT NULL,
	"effective_date" date NOT NULL,
	"previous_ctc" numeric(14, 2),
	"new_ctc" numeric(14, 2) NOT NULL,
	"remarks" text DEFAULT '' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_exit_details" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_intern_details" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_performance_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"kind" "hr_review_kind" NOT NULL,
	"period" text DEFAULT '' NOT NULL,
	"review_date" date,
	"rating" numeric(3, 1),
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hr_training" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"program" text NOT NULL,
	"training_date" date,
	"duration" text DEFAULT '' NOT NULL,
	"attendance" text DEFAULT '' NOT NULL,
	"status" "hr_training_status" DEFAULT 'planned' NOT NULL,
	"certification" text DEFAULT '' NOT NULL,
	"feedback" text DEFAULT '' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

DO $$ BEGIN
  ALTER TABLE "hr_assets" ADD CONSTRAINT "hr_assets_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_assets" ADD CONSTRAINT "hr_assets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_audit_trail" ADD CONSTRAINT "hr_audit_trail_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_audit_trail" ADD CONSTRAINT "hr_audit_trail_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_consultant_details" ADD CONSTRAINT "hr_consultant_details_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_consultant_details" ADD CONSTRAINT "hr_consultant_details_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_documents" ADD CONSTRAINT "hr_documents_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_documents" ADD CONSTRAINT "hr_documents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_bank" ADD CONSTRAINT "hr_employee_bank_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_bank" ADD CONSTRAINT "hr_employee_bank_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_education" ADD CONSTRAINT "hr_employee_education_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_education" ADD CONSTRAINT "hr_employee_education_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_employment" ADD CONSTRAINT "hr_employee_employment_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_employment" ADD CONSTRAINT "hr_employee_employment_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_identity" ADD CONSTRAINT "hr_employee_identity_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_identity" ADD CONSTRAINT "hr_employee_identity_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_personal" ADD CONSTRAINT "hr_employee_personal_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_personal" ADD CONSTRAINT "hr_employee_personal_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_salary" ADD CONSTRAINT "hr_employee_salary_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_salary" ADD CONSTRAINT "hr_employee_salary_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_salary_history" ADD CONSTRAINT "hr_employee_salary_history_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_employee_salary_history" ADD CONSTRAINT "hr_employee_salary_history_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_exit_details" ADD CONSTRAINT "hr_exit_details_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_exit_details" ADD CONSTRAINT "hr_exit_details_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_intern_details" ADD CONSTRAINT "hr_intern_details_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_intern_details" ADD CONSTRAINT "hr_intern_details_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_performance_reviews" ADD CONSTRAINT "hr_performance_reviews_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_performance_reviews" ADD CONSTRAINT "hr_performance_reviews_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_training" ADD CONSTRAINT "hr_training_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "hr_training" ADD CONSTRAINT "hr_training_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "hr_assets_employee_idx" ON "hr_assets" USING btree ("employee_id");

CREATE INDEX IF NOT EXISTS "hr_audit_employee_idx" ON "hr_audit_trail" USING btree ("employee_id","created_at");

CREATE UNIQUE INDEX IF NOT EXISTS "hr_consultant_details_employee_uq" ON "hr_consultant_details" USING btree ("employee_id");

CREATE INDEX IF NOT EXISTS "hr_documents_employee_idx" ON "hr_documents" USING btree ("employee_id","category");

CREATE UNIQUE INDEX IF NOT EXISTS "hr_employee_bank_employee_uq" ON "hr_employee_bank" USING btree ("employee_id");

CREATE UNIQUE INDEX IF NOT EXISTS "hr_employee_education_employee_uq" ON "hr_employee_education" USING btree ("employee_id");

CREATE UNIQUE INDEX IF NOT EXISTS "hr_employee_employment_employee_uq" ON "hr_employee_employment" USING btree ("employee_id");

CREATE INDEX IF NOT EXISTS "hr_employee_employment_type_idx" ON "hr_employee_employment" USING btree ("employment_type","employment_status");

CREATE UNIQUE INDEX IF NOT EXISTS "hr_employee_identity_employee_uq" ON "hr_employee_identity" USING btree ("employee_id");

CREATE UNIQUE INDEX IF NOT EXISTS "hr_employee_personal_employee_uq" ON "hr_employee_personal" USING btree ("employee_id");

CREATE UNIQUE INDEX IF NOT EXISTS "hr_employee_salary_employee_uq" ON "hr_employee_salary" USING btree ("employee_id");

CREATE INDEX IF NOT EXISTS "hr_salary_history_employee_idx" ON "hr_employee_salary_history" USING btree ("employee_id","effective_date");

CREATE UNIQUE INDEX IF NOT EXISTS "hr_exit_details_employee_uq" ON "hr_exit_details" USING btree ("employee_id");

CREATE UNIQUE INDEX IF NOT EXISTS "hr_intern_details_employee_uq" ON "hr_intern_details" USING btree ("employee_id");

CREATE INDEX IF NOT EXISTS "hr_performance_employee_idx" ON "hr_performance_reviews" USING btree ("employee_id","kind");

CREATE UNIQUE INDEX IF NOT EXISTS "hr_performance_one_summary_uq" ON "hr_performance_reviews" USING btree ("employee_id") WHERE kind = 'summary';

CREATE INDEX IF NOT EXISTS "hr_training_employee_idx" ON "hr_training" USING btree ("employee_id");

-- Records the migration as applied, so drizzle-kit migrate never runs it again.
CREATE SCHEMA IF NOT EXISTS drizzle;
CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint);
INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
SELECT '28b7f23af414b3b3df91e03d96fc868216e29ce60d9b0253d73222300c1e66bb', 1796127468046
WHERE NOT EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '28b7f23af414b3b3df91e03d96fc868216e29ce60d9b0253d73222300c1e66bb');

COMMIT;

-- Afterwards this should return 15 (the new tables):
-- SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('hr_assets', 'hr_audit_trail', 'hr_consultant_details', 'hr_documents', 'hr_employee_bank', 'hr_employee_education', 'hr_employee_employment', 'hr_employee_identity', 'hr_employee_personal', 'hr_employee_salary', 'hr_employee_salary_history', 'hr_exit_details', 'hr_intern_details', 'hr_performance_reviews', 'hr_training');
