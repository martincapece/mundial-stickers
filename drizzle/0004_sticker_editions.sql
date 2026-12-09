ALTER TABLE "stickers" ADD COLUMN "edition_id" integer;--> statement-breakpoint
ALTER TABLE "stickers" ADD COLUMN "special" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "stickers_edition_idx" ON "stickers" USING btree ("edition_id");--> statement-breakpoint
-- Los stickers inscriptos en la edición 2026 quedan ligados a ella; el resto, libres.
UPDATE "stickers" SET "edition_id" = e."tournament_id"
FROM "entries" e JOIN "tournaments" t ON t."id" = e."tournament_id"
WHERE e."sticker_id" = "stickers"."id" AND t."slug" = '2026' AND t."kind" = 'played' AND "stickers"."edition_id" IS NULL;
