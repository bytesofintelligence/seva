-- 042: More detail on sponsorship items, for the volunteer's item page.
--
-- sponsorship_items.impact  "Why it helps", e.g. "Feeds 50 families at our
--                           Friday kitchen". Optional, up to 1000 characters.
-- sponsorship_items.photos  up to 6 photos, in order ("Photo 1", ...).
--                           Stored in the same private `opportunity-photos`
--                           bucket and charity folder as opportunity photos
--                           (039), so the same upload/view rules apply.
--
-- (description stays: the app now labels it "What's needed".)
-- Safe to re-run.

BEGIN;

ALTER TABLE public.sponsorship_items
  ADD COLUMN IF NOT EXISTS impact TEXT,
  ADD COLUMN IF NOT EXISTS photos TEXT[] NOT NULL DEFAULT '{}';

ALTER TABLE public.sponsorship_items DROP CONSTRAINT IF EXISTS sponsorship_items_details_ok;
ALTER TABLE public.sponsorship_items ADD CONSTRAINT sponsorship_items_details_ok CHECK (
  (impact IS NULL OR length(impact) <= 1000)
  AND public.short_text_list_ok(photos, 6, 300)
);

COMMIT;
