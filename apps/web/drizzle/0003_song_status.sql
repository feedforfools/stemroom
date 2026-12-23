ALTER TYPE "public"."track_slot" ADD VALUE 'CUES';--> statement-breakpoint
ALTER TABLE "songs" ALTER COLUMN "tempo_midi_key" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "is_online" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "missing" text[] DEFAULT '{}' NOT NULL;