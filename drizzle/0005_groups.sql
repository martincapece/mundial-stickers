ALTER TABLE "entries" ADD COLUMN "group_tiebreak" integer;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "group_index" integer;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "stage" text DEFAULT 'knockout' NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "format" text DEFAULT 'knockout' NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "group_count" integer;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "group_size" integer;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "group_advance" integer;