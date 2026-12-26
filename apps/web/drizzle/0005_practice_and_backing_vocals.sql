-- Roles: 'other' goes; the backing vocals get their own. A new type, because one transaction cannot add an enum value and use it.
ALTER TYPE "public"."instrument_role" RENAME TO "instrument_role_old";--> statement-breakpoint
CREATE TYPE "public"."instrument_role" AS ENUM('vocals', 'bv1', 'bv2', 'keys', 'guitar', 'drums', 'bass', 'none');--> statement-breakpoint
ALTER TABLE "members" ALTER COLUMN "roles" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "members" ALTER COLUMN "roles" SET DATA TYPE "public"."instrument_role"[] USING array_remove("roles"::text[], 'other')::"public"."instrument_role"[];--> statement-breakpoint
ALTER TABLE "members" ALTER COLUMN "roles" SET DEFAULT '{}';--> statement-breakpoint
ALTER TABLE "tracks" ALTER COLUMN "role" SET DATA TYPE "public"."instrument_role" USING (CASE
  WHEN "slot"::text = 'BV1' AND "role"::text IN ('vocals', 'other') THEN 'bv1'
  WHEN "slot"::text = 'BV2' AND "role"::text IN ('vocals', 'other') THEN 'bv2'
  WHEN "role"::text = 'other' THEN 'none'
  ELSE "role"::text END)::"public"."instrument_role";--> statement-breakpoint
DROP TYPE "public"."instrument_role_old";--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "practice" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
UPDATE "members" SET "roles" = array_append("roles", 'bv1') WHERE "name" ILIKE 'silvia%';--> statement-breakpoint
UPDATE "members" SET "roles" = array_append("roles", 'bv2') WHERE "name" ILIKE 'vero%';
