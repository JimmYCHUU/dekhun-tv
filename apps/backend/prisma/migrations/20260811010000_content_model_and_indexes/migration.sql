-- DropIndex
DROP INDEX "articles_is_breaking_idx";

-- DropIndex
DROP INDEX "articles_status_idx";

-- AlterTable
ALTER TABLE "articles" ADD COLUMN     "featured_image_alt_bn" TEXT,
ADD COLUMN     "featured_image_alt_en" TEXT,
ADD COLUMN     "featured_image_caption_bn" TEXT,
ADD COLUMN     "featured_image_caption_en" TEXT,
ADD COLUMN     "featured_image_credit" VARCHAR(255),
ADD COLUMN     "seo_description_en" VARCHAR(320),
ADD COLUMN     "seo_title_en" VARCHAR(160),
ADD COLUMN     "sub_headline_en" TEXT,
ADD COLUMN     "video_duration_sec" INTEGER,
ADD COLUMN     "video_thumbnail_url" TEXT,
ADD COLUMN     "video_url" TEXT;

-- AlterTable
ALTER TABLE "media" ADD COLUMN     "alt_bn" TEXT,
ADD COLUMN     "alt_en" TEXT,
ADD COLUMN     "credit" VARCHAR(255),
ADD COLUMN     "height" INTEGER,
ADD COLUMN     "width" INTEGER;

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "body_en" TEXT,
ADD COLUMN     "failure_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "title_en" VARCHAR(255);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "bio_bn" TEXT,
ADD COLUMN     "bio_en" TEXT,
ADD COLUMN     "name_bn" VARCHAR(255);

-- CreateTable
CREATE TABLE "article_revisions" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "editor_id" UUID NOT NULL,
    "title_bn" TEXT NOT NULL,
    "title_en" TEXT,
    "sub_headline" TEXT,
    "body_bn" JSONB,
    "body_en" JSONB,
    "status" "ArticleStatus" NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_slug_history" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "article_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_slug_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "article_revisions_article_id_created_at_idx" ON "article_revisions"("article_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "article_revisions_editor_id_idx" ON "article_revisions"("editor_id");

-- CreateIndex
CREATE UNIQUE INDEX "article_slug_history_slug_key" ON "article_slug_history"("slug");

-- CreateIndex
CREATE INDEX "article_slug_history_article_id_idx" ON "article_slug_history"("article_id");

-- CreateIndex
CREATE INDEX "articles_is_breaking_status_idx" ON "articles"("is_breaking", "status");

-- CreateIndex
CREATE INDEX "articles_status_created_at_idx" ON "articles"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "articles_status_views_count_idx" ON "articles"("status", "views_count" DESC);

-- CreateIndex
CREATE INDEX "articles_status_scheduled_at_idx" ON "articles"("status", "scheduled_at");

-- CreateIndex
CREATE INDEX "categories_name_bn_idx" ON "categories"("name_bn");

-- CreateIndex
CREATE INDEX "notifications_sent_by_idx" ON "notifications"("sent_by");

-- CreateIndex
CREATE INDEX "tags_name_bn_idx" ON "tags"("name_bn");

-- ─────────────────────────────────────────────────────────
-- Deduplicate tag names before adding the unique constraint.
--
-- Until now nothing prevented creating the same tag twice: the slug carried a
-- millisecond timestamp suffix, so "রাজনীতি" created twice produced two rows
-- with different slugs. Adding tags_name_bn_key to a table that already holds
-- duplicates would abort the whole migration, so merge them first: keep the
-- oldest row for each name, repoint its article links, and drop the rest.
-- ─────────────────────────────────────────────────────────

-- Repoint article_tags at the surviving (oldest) tag for each duplicated name.
-- ON CONFLICT DO NOTHING covers articles already linked to both duplicates,
-- which would otherwise violate the (article_id, tag_id) primary key.
INSERT INTO "article_tags" ("article_id", "tag_id")
SELECT at."article_id", keeper."id"
FROM "article_tags" at
JOIN "tags" losing ON losing."id" = at."tag_id"
JOIN (
  SELECT DISTINCT ON ("name_bn") "name_bn", "id"
  FROM "tags"
  ORDER BY "name_bn", "created_at" ASC, "id" ASC
) keeper ON keeper."name_bn" = losing."name_bn"
WHERE keeper."id" <> losing."id"
ON CONFLICT DO NOTHING;

-- Remove the now-orphaned links, then the duplicate tags themselves.
DELETE FROM "article_tags"
WHERE "tag_id" IN (
  SELECT t."id" FROM "tags" t
  JOIN (
    SELECT DISTINCT ON ("name_bn") "name_bn", "id"
    FROM "tags"
    ORDER BY "name_bn", "created_at" ASC, "id" ASC
  ) k ON k."name_bn" = t."name_bn"
  WHERE k."id" <> t."id"
);

DELETE FROM "tags" t
USING (
  SELECT DISTINCT ON ("name_bn") "name_bn", "id"
  FROM "tags"
  ORDER BY "name_bn", "created_at" ASC, "id" ASC
) k
WHERE k."name_bn" = t."name_bn" AND k."id" <> t."id";

-- CreateIndex
CREATE UNIQUE INDEX "tags_name_bn_key" ON "tags"("name_bn");

-- CreateIndex
CREATE INDEX "users_created_at_idx" ON "users"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "article_revisions" ADD CONSTRAINT "article_revisions_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_revisions" ADD CONSTRAINT "article_revisions_editor_id_fkey" FOREIGN KEY ("editor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_slug_history" ADD CONSTRAINT "article_slug_history_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

