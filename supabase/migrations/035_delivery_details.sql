-- 035: Delivery details: pick up & drop off, or an area for a while.
--
-- delivery_mode     'route' (pick up from A, deliver to B) or 'area' (cover
--                   the opportunity's location for a while). NULL = not given.
-- pickup_location   free-text address/postcode for routes
-- dropoff_location  free-text address/postcode for routes
-- duration_minutes  roughly how long (used for area deliveries)
--
-- All optional. Series keep them in their JSON template; this re-creates
-- generate_series_occurrences (as in 034) so each generated week copies them.
--
-- Safe to re-run.

ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS delivery_mode    TEXT,
  ADD COLUMN IF NOT EXISTS pickup_location  TEXT,
  ADD COLUMN IF NOT EXISTS dropoff_location TEXT,
  ADD COLUMN IF NOT EXISTS duration_minutes INT;

ALTER TABLE public.opportunities DROP CONSTRAINT IF EXISTS opportunities_delivery_ok;
ALTER TABLE public.opportunities ADD CONSTRAINT opportunities_delivery_ok CHECK (
  (delivery_mode IS NULL OR delivery_mode IN ('route', 'area'))
  AND (pickup_location IS NULL OR length(pickup_location) <= 200)
  AND (dropoff_location IS NULL OR length(dropoff_location) <= 200)
  AND (duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 1440)
);

-- Series generation: same as 034, plus the delivery fields.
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
    -- (034/035: identical to 027 apart from copying the tag and delivery fields.)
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
      requirements, custom_tags,
      delivery_mode, pickup_location, dropoff_location, duration_minutes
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
      (v_series.template->>'duration_minutes')::INT
    );

    v_inserted_count := v_inserted_count + 1;
  END LOOP;

  RETURN v_inserted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_series_occurrences(uuid,date,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_series_occurrences(uuid,date,integer) TO authenticated;
