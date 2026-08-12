-- CreateEnum
CREATE TYPE "LiveProvider" AS ENUM ('HLS', 'YOUTUBE');

-- CreateEnum
CREATE TYPE "YoutubeIdKind" AS ENUM ('VIDEO', 'CHANNEL');

-- CreateEnum
CREATE TYPE "LiveAirState" AS ENUM ('AUTO', 'FORCE_ON', 'FORCE_OFF');

-- CreateEnum
CREATE TYPE "ProgrammeRecurrence" AS ENUM ('NONE', 'DAILY', 'WEEKLY');

-- CreateTable
CREATE TABLE "live_channels" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "title_bn" VARCHAR(255) NOT NULL,
    "title_en" VARCHAR(255),
    "description_bn" TEXT,
    "description_en" TEXT,
    "provider" "LiveProvider" NOT NULL DEFAULT 'HLS',
    "hls_url" TEXT,
    "youtube_id" VARCHAR(64),
    "youtube_id_kind" "YoutubeIdKind",
    "captions_url" TEXT,
    "captions_lang" VARCHAR(16),
    "poster_url" TEXT,
    "poster_alt_bn" TEXT,
    "poster_alt_en" TEXT,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "air_state" "LiveAirState" NOT NULL DEFAULT 'AUTO',
    "off_air_notice_bn" TEXT,
    "off_air_notice_en" TEXT,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "live_channels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "programmes" (
    "id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "title_bn" VARCHAR(255) NOT NULL,
    "title_en" VARCHAR(255),
    "description_bn" TEXT,
    "description_en" TEXT,
    "host_bn" VARCHAR(255),
    "host_en" VARCHAR(255),
    "thumbnail_url" TEXT,
    "starts_at" TIMESTAMPTZ NOT NULL,
    "ends_at" TIMESTAMPTZ NOT NULL,
    "recurrence" "ProgrammeRecurrence" NOT NULL DEFAULT 'NONE',
    "recurrence_until" TIMESTAMPTZ,
    "is_repeat" BOOLEAN NOT NULL DEFAULT false,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "category_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "programmes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "live_channels_slug_key" ON "live_channels"("slug");

-- CreateIndex
CREATE INDEX "live_channels_is_primary_is_enabled_idx" ON "live_channels"("is_primary", "is_enabled");

-- CreateIndex
CREATE INDEX "programmes_channel_id_is_published_starts_at_idx" ON "programmes"("channel_id", "is_published", "starts_at");

-- CreateIndex
CREATE INDEX "programmes_channel_id_starts_at_idx" ON "programmes"("channel_id", "starts_at");

-- CreateIndex
CREATE INDEX "programmes_category_id_idx" ON "programmes"("category_id");

-- AddForeignKey
ALTER TABLE "programmes" ADD CONSTRAINT "programmes_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "live_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "programmes" ADD CONSTRAINT "programmes_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
