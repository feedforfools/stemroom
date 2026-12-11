CREATE TYPE "public"."instrument_role" AS ENUM('vocals', 'keys', 'guitar', 'drums', 'bass', 'other');--> statement-breakpoint
CREATE TYPE "public"."track_slot" AS ENUM('LV', 'BV1', 'BV2', 'KEYS', 'GTR', 'DRUMS', 'BASS', 'BACKING', 'SPARE1', 'SPARE2');--> statement-breakpoint
CREATE TABLE "comment_likes" (
	"comment_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comment_likes_comment_id_member_id_pk" PRIMARY KEY("comment_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"song_id" uuid NOT NULL,
	"parent_id" uuid,
	"track_slot" text,
	"author_id" uuid NOT NULL,
	"body" text NOT NULL,
	"start_sec" double precision,
	"end_sec" double precision,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comments_body_check" CHECK (char_length("comments"."body") <= 4000),
	CONSTRAINT "comments_thread_shape_check" CHECK (("comments"."parent_id" IS NULL AND "comments"."start_sec" IS NOT NULL AND "comments"."end_sec" >= "comments"."start_sec")
      OR ("comments"."parent_id" IS NOT NULL AND "comments"."start_sec" IS NULL AND "comments"."end_sec" IS NULL AND "comments"."track_slot" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "member_song_visits" (
	"member_id" uuid NOT NULL,
	"song_id" uuid NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	CONSTRAINT "member_song_visits_member_id_song_id_pk" PRIMARY KEY("member_id","song_id")
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"short_name" varchar(12) NOT NULL,
	"color" varchar(7) NOT NULL,
	"roles" "instrument_role"[] DEFAULT '{}' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mixes" (
	"member_id" uuid NOT NULL,
	"song_id" uuid NOT NULL,
	"state" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mixes_member_id_song_id_pk" PRIMARY KEY("member_id","song_id")
);
--> statement-breakpoint
CREATE TABLE "songs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"artist" text,
	"music_key" text,
	"notes" text,
	"setlist_position" integer NOT NULL,
	"duration_sec" double precision NOT NULL,
	"tempo_map" jsonb NOT NULL,
	"tempo_midi_key" text NOT NULL,
	"tempo_offset_sec" double precision DEFAULT 0 NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "songs_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "tracks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"song_id" uuid NOT NULL,
	"slot" "track_slot" NOT NULL,
	"display_name" text NOT NULL,
	"role" "instrument_role" NOT NULL,
	"color" varchar(7) NOT NULL,
	"position" smallint NOT NULL,
	"default_gain_db" real DEFAULT 0 NOT NULL,
	"default_pan" real DEFAULT 0 NOT NULL,
	"object_key" text NOT NULL,
	"peaks_key" text NOT NULL,
	"content_hash" char(64) NOT NULL,
	"bytes" integer NOT NULL,
	"channels" smallint NOT NULL,
	"sample_rate" integer NOT NULL,
	"duration_sec" double precision NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tracks_song_id_slot_unique" UNIQUE("song_id","slot"),
	CONSTRAINT "tracks_channels_check" CHECK ("tracks"."channels" IN (1,2))
);
--> statement-breakpoint
ALTER TABLE "comment_likes" ADD CONSTRAINT "comment_likes_comment_id_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment_likes" ADD CONSTRAINT "comment_likes_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_song_id_songs_id_fk" FOREIGN KEY ("song_id") REFERENCES "public"."songs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_parent_id_comments_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_author_id_members_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_resolved_by_members_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_song_visits" ADD CONSTRAINT "member_song_visits_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_song_visits" ADD CONSTRAINT "member_song_visits_song_id_songs_id_fk" FOREIGN KEY ("song_id") REFERENCES "public"."songs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mixes" ADD CONSTRAINT "mixes_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mixes" ADD CONSTRAINT "mixes_song_id_songs_id_fk" FOREIGN KEY ("song_id") REFERENCES "public"."songs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracks" ADD CONSTRAINT "tracks_song_id_songs_id_fk" FOREIGN KEY ("song_id") REFERENCES "public"."songs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "comments_song_idx" ON "comments" USING btree ("song_id","created_at");--> statement-breakpoint
CREATE INDEX "comments_parent_idx" ON "comments" USING btree ("parent_id");