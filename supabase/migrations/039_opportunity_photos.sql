-- 039: Photos on opportunities.
--
-- opportunities.photos  up to 6 storage paths in the `opportunity-photos`
--                       bucket, in order: the app labels them "Photo 1",
--                       "Photo 2", ... so a description can refer to them.
--
-- Bucket `opportunity-photos` (private, served by signed URLs like avatars):
--   * any signed-in user can view (volunteers browse opportunities);
--   * only a charity's owner can add, replace or remove photos, and only in
--     its own folder: <charity_id>/<file>.
--   * 10 MB per file, images only (the app shrinks photos well below that).
--
-- Series keep photos in their JSON template; generate_series_occurrences is
-- re-created (as in 036) so each generated week copies them.
--
-- Safe to re-run.

BEGIN;

ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS photos TEXT[] NOT NULL DEFAULT '{}';

ALTER TABLE public.opportunities DROP CONSTRAINT IF EXISTS opportunities_photos_ok;
ALTER TABLE public.opportunities ADD CONSTRAINT opportunities_photos_ok
  CHECK (public.short_text_list_ok(photos, 6, 300));

-- ---------------------------------------------------------------------------
-- Bucket. Hosted Supabase has size/type limits on buckets; the local test
-- harness only has (id, public), so add those columns' values when present.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'storage' AND table_name = 'buckets' AND column_name = 'file_size_limit'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('opportunity-photos', 'opportunity-photos', false, 10485760,
            ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
    ON CONFLICT (id) DO UPDATE
      SET public = false,
          file_size_limit = EXCLUDED.file_size_limit,
          allowed_mime_types = EXCLUDED.allowed_mime_types;
  ELSE
    INSERT INTO storage.buckets (id, public) VALUES ('opportunity-photos', false)
    ON CONFLICT (id) DO UPDATE SET public = false;
  END IF;
END $$;

-- Is the first folder of this path a charity the caller owns?
CREATE OR REPLACE FUNCTION public.owns_charity_folder(p_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.charities c
    WHERE c.id::text = (storage.foldername(p_name))[1]
      AND c.owner_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.owns_charity_folder(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owns_charity_folder(TEXT) TO authenticated;

DROP POLICY IF EXISTS opportunity_photos_select ON storage.objects;
CREATE POLICY opportunity_photos_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'opportunity-photos');

DROP POLICY IF EXISTS opportunity_photos_insert ON storage.objects;
CREATE POLICY opportunity_photos_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'opportunity-photos' AND public.owns_charity_folder(name));

DROP POLICY IF EXISTS opportunity_photos_update ON storage.objects;
CREATE POLICY opportunity_photos_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'opportunity-photos' AND public.owns_charity_folder(name))
  WITH CHECK (bucket_id = 'opportunity-photos' AND public.owns_charity_folder(name));

DROP POLICY IF EXISTS opportunity_photos_delete ON storage.objects;
CREATE POLICY opportunity_photos_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'opportunity-photos' AND public.owns_charity_folder(name));

-- ---------------------------------------------------------------------------
-- Series generation: same as 036, plus photos.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_series_occurrences(
  p_series_id UUID,
  p_from_date DATE,
  p_weeks INT
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_series opportunity_series%ROWTYPE;
  v_week INT;
  v_week_start DATE;
  v_occurrence_date DATE;
  v_starts_at TIMESTAMPTZ;
  v_inserted_count INT := 0;
  v_day_offset INT;
BEGIN
  SELECT * INTO v_series FROM opportunity_series WHERE id = p_series_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'opportunity_series % not found', p_series_id;
  END IF;

  -- AUTHORIZATION (027): only the charity's owner (or service role / cron).
  IF (SELECT auth.role()) = 'authenticated'
     AND NOT EXISTS (
       SELECT 1 FROM charities c
       WHERE c.id = v_series.charity_id
         AND c.owner_id = (SELECT auth.uid())
     )
  THEN
    RAISE EXCEPTION 'Not authorized to generate occurrences for this series'
      USING ERRCODE = '42501';
  END IF;

  IF p_weeks IS NULL OR p_weeks < 1 OR p_weeks > 104 THEN
    RAISE EXCEPTION 'p_weeks must be between 1 and 104 (got %)', p_weeks;
  END IF;

  FOR v_week IN 0..(p_weeks - 1) LOOP
    v_week_start := p_from_date + (v_week * 7);

    v_day_offset := (v_series.recurrence_day_of_week - EXTRACT(DOW FROM v_week_start)::INT + 7) % 7;
    v_occurrence_date := v_week_start + v_day_offset;

    -- exception_dates are handled by the app after generation (024).
    IF EXISTS (
      SELECT 1 FROM opportunities
      WHERE series_id = p_series_id
      AND occurrence_date = v_occurrence_date
    ) THEN
      CONTINUE;
    END IF;

    v_starts_at := (v_occurrence_date || ' ' || v_series.template_time)::TIMESTAMP AT TIME ZONE 'Europe/London';

    INSERT INTO opportunities (
      charity_id, title, description, location, type,
      latitude, longitude, target_volunteers, max_volunteers,
      signup_mode, featured, series_id, occurrence_date,
      starts_at, status, spots_filled,
      requirements, custom_tags,
      delivery_mode, pickup_location, dropoff_location, duration_minutes,
      allow_overflow, signups_paused,
      photos
    )
    VALUES (
      v_series.charity_id,
      v_series.template->>'title',
      v_series.template->>'description',
      v_series.template->>'location',
      v_series.template->>'type',
      (v_series.template->>'latitude')::NUMERIC,
      (v_series.template->>'longitude')::NUMERIC,
      (v_series.template->>'target_volunteers')::INT,
      (v_series.template->>'max_volunteers')::INT,
      v_series.template->>'signup_mode',
      COALESCE((v_series.template->>'featured')::BOOLEAN, false),
      p_series_id,
      v_occurrence_date,
      v_starts_at,
      'active',
      0,
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_series.template->'requirements', '[]'::jsonb))),
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_series.template->'custom_tags', '[]'::jsonb))),
      v_series.template->>'delivery_mode',
      v_series.template->>'pickup_location',
      v_series.template->>'dropoff_location',
      (v_series.template->>'duration_minutes')::INT,
      COALESCE((v_series.template->>'allow_overflow')::BOOLEAN, false),
      COALESCE((v_series.template->>'signups_paused')::BOOLEAN, false),
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_series.template->'photos', '[]'::jsonb)))
    );

    v_inserted_count := v_inserted_count + 1;
  END LOOP;

  RETURN v_inserted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_series_occurrences(uuid,date,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_series_occurrences(uuid,date,integer) TO authenticated;

COMMIT;
