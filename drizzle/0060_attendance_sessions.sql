CREATE TABLE "att_sessions" (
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
--> statement-breakpoint
ALTER TABLE "att_sessions" ADD CONSTRAINT "att_sessions_attendance_id_att_attendance_id_fk" FOREIGN KEY ("attendance_id") REFERENCES "public"."att_attendance"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "att_sessions_attendance_idx" ON "att_sessions" USING btree ("attendance_id");--> statement-breakpoint
CREATE INDEX "att_sessions_user_date_idx" ON "att_sessions" USING btree ("user_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "att_sessions_one_open_uq" ON "att_sessions" USING btree ("attendance_id") WHERE "att_sessions"."check_out_time" is null;