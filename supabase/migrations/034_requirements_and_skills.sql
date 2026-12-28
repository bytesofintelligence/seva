-- 034: "What does this need?" tags on opportunities, and volunteer skills.
--
-- opportunities.requirements  preset keys a charity ticks (own_car, van,
--                             heavy_lifting, ...). The list of keys lives in
--                             the app (src/constants/requirements.ts).
-- opportunities.custom_tags   up to 5 short free-text tags ("Bring gloves").
-- profiles.skills             preset skill keys a volunteer toggles; the keys
--                             that match a requirement use the same name.
-- profiles.custom_skills      up to 10 short free-text skills.
--
-- profiles.can_drive / can_drive_van are copied into skills and left in
-- place (the build already in testers' hands still reads them).
--
-- Recurring series keep the tags in their JSON template; this re-creates
-- generate_series_occurrences (027) so each generated week copies them.
--
-- Safe to re-run.

ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS requirements TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS custom_tags  TEXT[] NOT NULL DEFAULT '{}';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS skills        TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS custom_skills TEXT[] NOT NULL DEFAULT '{}';

-- Carry over the old driving switches.
UPDATE public.profiles
SET skills = array_remove(ARRAY[
      CASE WHEN can_drive THEN 'own_car' END,
      CASE WHEN can_drive_van THEN 'van' END
    ], NULL)
WHERE (can_drive OR can_drive_van) AND skills = '{}';

-- Keep the lists short and tidy: at most max_items entries, none blank, none
-- longer than max_len characters.
CREATE OR REPLACE FUNCTION public.short_text_list_ok(arr TEXT[], max_items INT, max_len INT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(cardinality(arr), 0) <= max_items
     AND NOT EXISTS (
       SELECT 1 FROM unnest(arr) AS x
       WHERE x IS NULL OR length(btrim(x)) = 0 OR length(x) > max_len
     );
$$;

GRANT EXECUTE ON FUNCTION public.short_text_list_ok(TEXT[], INT, INT) TO authenticated;

ALTER TABLE public.opportunities DROP CONSTRAINT IF EXISTS opportunities_requirements_ok;
ALTER TABLE public.opportunities ADD CONSTRAINT opportunities_requirements_ok
  CHECK (public.short_text_list_ok(requirements, 20, 40));
ALTER TABLE public.opportunities DROP CONSTRAINT IF EXISTS opportunities_custom_tags_ok;
ALTER TABLE public.opportunities ADD CONSTRAINT opportunities_custom_tags_ok
  CHECK (public.short_text_list_ok(custom_tags, 5, 30));
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_skills_ok;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_skills_ok
  CHECK (public.short_text_list_ok(skills, 20, 40));
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_custom_skills_ok;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_custom_skills_ok
  CHECK (public.short_text_list_ok(custom_skills, 10, 30));

-- Series generation: same as 027, plus the two tag columns.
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

  -- AUTHORIZATION (new in 027). This function is SECURITY DEFINER, so it
  -- bypasses the opportunities RLS policies entirely. Without this check any
  -- authenticated user could materialise occurrences into any charity's
  -- series. Only gate real end-user traffic: service_role and cron (no JWT
  -- role, or 'service_role') must still be able to extend the horizon.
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

  -- Bound the work. The loop inserts one row per week, so an unbounded
  -- p_weeks is a row-count amplification vector.
  IF p_weeks IS NULL OR p_weeks < 1 OR p_weeks > 104 THEN
    RAISE EXCEPTION 'p_weeks must be between 1 and 104 (got %)', p_weeks;
  END IF;

  FOR v_week IN 0..(p_weeks - 1) LOOP
    v_week_start := p_from_date + (v_week * 7);

    -- Next occurrence date on or after v_week_start matching recurrence_day_of_week.
    v_day_offset := (v_series.recurrence_day_of_week - EXTRACT(DOW FROM v_week_start)::INT + 7) % 7;
    v_occurrence_date := v_week_start + v_day_offset;

    -- NOTE: exception_dates are deliberately NOT consulted here. Per 024, the
    -- app cancels already-generated occurrences on those dates immediately
    -- after generation. Preserved exactly so 027 changes no behaviour.
    -- (034: identical to 027 apart from copying requirements/custom_tags.)
    -- Skip if a row for this series already exists on this occurrence_date.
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
      requirements, custom_tags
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
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_series.template->'custom_tags', '[]'::jsonb)))
    );

    v_inserted_count := v_inserted_count + 1;
  END LOOP;

  RETURN v_inserted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_series_occurrences(uuid,date,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_series_occurrences(uuid,date,integer) TO authenticated;
