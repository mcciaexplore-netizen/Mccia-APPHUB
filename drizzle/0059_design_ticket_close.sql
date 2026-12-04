ALTER TABLE "design_tickets" ADD COLUMN "status_detail" text DEFAULT 'open';--> statement-breakpoint
ALTER TABLE "design_tickets" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "design_tickets" ADD COLUMN "closed_by" uuid;--> statement-breakpoint
ALTER TABLE "design_tickets" ADD COLUMN "close_note" text DEFAULT '';--> statement-breakpoint
ALTER TABLE "design_tickets" ADD COLUMN "parent_ticket_id" uuid;--> statement-breakpoint
ALTER TABLE "design_tickets" ADD COLUMN "reticket_number" integer DEFAULT 0;--> statement-breakpoint
ALTER TABLE "design_tickets" ADD CONSTRAINT "design_tickets_parent_ticket_id_design_tickets_id_fk" FOREIGN KEY ("parent_ticket_id") REFERENCES "public"."design_tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "design_tickets_parent_ticket_idx" ON "design_tickets" USING btree ("parent_ticket_id");--> statement-breakpoint
ALTER TABLE "design_tickets" ADD CONSTRAINT "design_tickets_status_detail_check" CHECK ("design_tickets"."status_detail" IN ('open', 'in_progress', 'reviewed', 'closed', 'closed_without_review'));