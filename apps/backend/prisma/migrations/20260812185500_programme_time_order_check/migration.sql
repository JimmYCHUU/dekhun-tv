-- A slot that ends before it starts is not a schedule bug the UI can catch
-- reliably: a timezone conversion mistake in the CMS produces exactly this
-- shape, and the recurrence projection would then emit negative-length
-- occurrences forever, one per day, with nothing to notice from the outside.
--
-- Prisma cannot express a CHECK in schema.prisma, so it lives in hand-written
-- SQL — following the precedent set by 20260811010000_content_model_and_indexes,
-- which hand-wrote its tag de-duplication block for the same reason.
--
-- Separate from the 20260812185053_live_tv migration that created the table
-- because that one is already applied, and editing an applied migration
-- invalidates the checksum Prisma stores for it.
ALTER TABLE "programmes"
  ADD CONSTRAINT "programmes_time_order_check" CHECK ("ends_at" > "starts_at");
