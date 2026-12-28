-- 036: How many volunteers a session takes, made explicit.
--
-- Before this, the limit was COALESCE(max_volunteers, target_volunteers):
-- a blank "max" meant "fixed at the target" (the form said "unlimited"),
-- and there was no way to say "as many as want to come".
--
-- New columns on opportunities:
--   allow_overflow   false: target_volunteers is the exact limit.
--                    true:  target_volunteers is what the charity hopes for;
--                           max_volunteers is the upper limit, NULL = no limit.
--   signups_paused   true stops new sign-ups (and bigger groups) without
--                    touching anyone already signed up.
--   offline_signups  places taken by people who signed up by phone / in
--                    person. They count toward the limit and toward
--                    opportunity_volunteer_counts.volunteers_count.
--
-- The limit is now:
--   allow_overflow ? max_volunteers (NULL = none) : target_volunteers
--
-- normalize_opportunity_capacity keeps old rows and older app builds (which
-- only send target + max) meaning what they meant:
--   max > target  -> allow_overflow = true (aim for target, accept up to max)
--   max = target  -> fixed at target (max cleared)
--   max < target  -> fixed at max    (the max was always the real limit)
--
-- Also re-creates:
--   * enforce_application_rules (029): new limit, offline places, pause, and a
--     clearer message when a volunteer makes their group bigger.
--   * opportunity_volunteer_counts: volunteers_count includes offline places.
--   * generate_series_occurrences (035): copies allow_overflow and
--     signups_paused from the series template.
--
-- Safe to re-run.

BEGIN;

ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS allow_overflow  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS signups_paused  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS offline_signups INT     NOT NULL DEFAULT 0;

-- ---------------------------------------------------------------------------
-- Normalise target / max / allow_overflow on every write.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalize_opportunity_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  -- Switching extra volunteers off (only the new app does this) clears the
  -- upper limit, so the target becomes the limit.
  IF TG_OP = 'UPDATE' AND OLD.allow_overflow AND NOT NEW.allow_overflow THEN
    NEW.max_volunteers := NULL;
  END IF;

  IF NEW.max_volunteers IS NOT NULL AND NEW.target_volunteers IS NOT NULL THEN
    IF NEW.max_volunteers > NEW.target_volunteers THEN
      NEW.allow_overflow := true;
    ELSE
      -- An upper limit at or below the target: the upper limit is the limit.
      NEW.target_volunteers := NEW.max_volunteers;
      NEW.max_volunteers := NULL;
      NEW.allow_overflow := false;
    END IF;
  END IF;

  IF NOT NEW.allow_overflow THEN
    NEW.max_volunteers := NULL;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.normalize_opportunity_capacity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS normalize_opportunity_capacity_trigger ON public.opportunities;
CREATE TRIGGER normalize_opportunity_capacity_trigger
  BEFORE INSERT OR UPDATE ON public.opportunities
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_opportunity_capacity();

-- Existing rows: run them through the trigger once.
UPDATE public.opportunities
SET max_volunteers = max_volunteers
WHERE max_volunteers IS NOT NULL;

ALTER TABLE public.opportunities DROP CONSTRAINT IF EXISTS opportunities_capacity_ok;
ALTER TABLE public.opportunities ADD CONSTRAINT opportunities_capacity_ok CHECK (
  (max_volunteers IS NULL OR (allow_overflow AND max_volunteers > target_volunteers))
  AND offline_signups BETWEEN 0 AND 1000
);

-- ---------------------------------------------------------------------------
-- Counts: offline places count as signed up.
-- Same columns, in the same order, as 023's view.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.opportunity_volunteer_counts AS
SELECT
  opp.id,
  opp.charity_id,
  opp.series_id,
  opp.occurrence_date,
  (COALESCE(SUM(CASE WHEN app.status IN ('confirmed', 'approved', 'in_progress', 'completed') THEN app.party_size ELSE 0 END), 0)
    + opp.offline_signups)::BIGINT AS volunteers_count,
  COUNT(CASE WHEN app.status IN ('pending', 'confirmed', 'approved', 'in_progress', 'completed') THEN 1 END)::BIGINT AS signups_count
FROM public.opportunities opp
LEFT JOIN public.applications app ON app.opportunity_id = opp.id
GROUP BY opp.id, opp.charity_id, opp.series_id, opp.occurrence_date;

-- ---------------------------------------------------------------------------
-- Sign-up rules (029), with the new limit, offline places and pause.
-- Unchanged apart from the lines marked 036.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_application_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  c_taking_a_place CONSTANT TEXT[] := ARRAY['confirmed', 'approved', 'in_progress', 'completed'];
  c_active         CONSTANT TEXT[] := ARRAY['pending', 'confirmed', 'approved'];

  v_uid           UUID := (SELECT auth.uid());
  v_is_volunteer  BOOLEAN;
  v_is_owner      BOOLEAN;
  v_consumes      BOOLEAN;
  v_status_change BOOLEAN;

  v_opp_status    TEXT;
  v_signup_mode   TEXT;
  v_cap           INT;
  v_owner_id      UUID;
  v_paused        BOOLEAN;  -- 036
  v_offline       INT;      -- 036
  v_initial       TEXT;
  v_party         INT;
  v_taken         BIGINT;
  v_left          BIGINT;
BEGIN
  IF (SELECT auth.role()) IS DISTINCT FROM 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF NEW.party_size IS NULL THEN
    NEW.party_size := 1;
  END IF;
  v_party := NEW.party_size;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.volunteer_id IS DISTINCT FROM OLD.volunteer_id
       OR NEW.opportunity_id IS DISTINCT FROM OLD.opportunity_id
       OR NEW.applied_at IS DISTINCT FROM OLD.applied_at THEN
      RAISE EXCEPTION 'A sign-up cannot be moved to another volunteer or opportunity'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  v_status_change := TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status;

  v_consumes := TG_OP = 'INSERT'
    OR (v_status_change AND NEW.status = ANY (c_active))
    OR v_party > COALESCE(OLD.party_size, 1);

  -- 036: the limit is the upper limit when extra volunteers are welcome
  -- (NULL = no limit), otherwise the target.
  IF v_consumes THEN
    SELECT o.status, o.signup_mode,
           CASE WHEN o.allow_overflow THEN o.max_volunteers ELSE COALESCE(o.max_volunteers, o.target_volunteers) END,
           c.owner_id, o.signups_paused, o.offline_signups
      INTO v_opp_status, v_signup_mode, v_cap, v_owner_id, v_paused, v_offline
    FROM public.opportunities o
    JOIN public.charities c ON c.id = o.charity_id
    WHERE o.id = NEW.opportunity_id
    FOR NO KEY UPDATE OF o;
  ELSE
    SELECT o.status, o.signup_mode,
           CASE WHEN o.allow_overflow THEN o.max_volunteers ELSE COALESCE(o.max_volunteers, o.target_volunteers) END,
           c.owner_id, o.signups_paused, o.offline_signups
      INTO v_opp_status, v_signup_mode, v_cap, v_owner_id, v_paused, v_offline
    FROM public.opportunities o
    JOIN public.charities c ON c.id = o.charity_id
    WHERE o.id = NEW.opportunity_id;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This opportunity no longer exists';
  END IF;

  v_is_volunteer := NEW.volunteer_id = v_uid;
  v_is_owner     := v_owner_id = v_uid;
  v_initial      := CASE WHEN v_signup_mode = 'auto_confirm' THEN 'confirmed' ELSE 'pending' END;

  IF NOT (v_is_volunteer OR v_is_owner) THEN
    RAISE EXCEPTION 'Not authorized to change this sign-up' USING ERRCODE = '42501';
  END IF;

  -- --------------------------------------------------------------------------
  -- Status
  -- --------------------------------------------------------------------------
  IF TG_OP = 'INSERT'
     OR (v_is_volunteer AND OLD.status = 'cancelled' AND NEW.status IN ('pending', 'confirmed')) THEN
    IF NOT v_is_volunteer THEN
      RAISE EXCEPTION 'You can only sign up as yourself' USING ERRCODE = '42501';
    END IF;
    IF NEW.status NOT IN ('pending', 'confirmed') THEN
      RAISE EXCEPTION 'A new sign-up cannot start as %', NEW.status USING ERRCODE = '42501';
    END IF;
    IF v_opp_status IN ('cancelled', 'draft') THEN
      RAISE EXCEPTION 'This opportunity is not open for sign-ups';
    END IF;
    NEW.status := v_initial;

  ELSIF NOT v_status_change THEN
    NULL;

  ELSIF v_is_volunteer AND OLD.status = ANY (c_active) AND NEW.status = 'cancelled' THEN
    NULL;  -- withdraw

  ELSIF v_is_owner AND OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected') THEN
    NULL;  -- coordinator decision

  ELSIF v_is_owner AND OLD.status = ANY (c_active) AND NEW.status = 'cancelled' THEN
    NULL;  -- session cancelled

  ELSIF v_is_owner AND OLD.status IN ('confirmed', 'approved') AND NEW.status IN ('in_progress', 'completed') THEN
    NULL;  -- attendance

  ELSIF v_is_owner AND OLD.status = 'in_progress' AND NEW.status = 'completed' THEN
    NULL;

  ELSE
    RAISE EXCEPTION 'This sign-up cannot be changed from % to %', OLD.status, NEW.status
      USING ERRCODE = '42501';
  END IF;

  -- --------------------------------------------------------------------------
  -- Details (party size, answers)
  -- --------------------------------------------------------------------------
  IF TG_OP = 'UPDATE'
     AND (NEW.party_size IS DISTINCT FROM COALESCE(OLD.party_size, 1)
          OR NEW.additional_info IS DISTINCT FROM OLD.additional_info
          OR NEW.cover_letter IS DISTINCT FROM OLD.cover_letter) THEN
    IF NOT v_is_volunteer THEN
      RAISE EXCEPTION 'Only the volunteer can edit the details of their sign-up'
        USING ERRCODE = '42501';
    END IF;
    IF NOT (NEW.status = ANY (c_active)) THEN
      RAISE EXCEPTION 'This sign-up can no longer be edited';
    END IF;
  END IF;

  -- --------------------------------------------------------------------------
  -- 036: Paused. Volunteers can't join or grow their group; anyone already
  -- signed up keeps their place and can still shrink it or withdraw. The
  -- coordinator can still accept people who applied before the pause.
  -- --------------------------------------------------------------------------
  IF v_consumes AND v_is_volunteer AND NEW.status = ANY (c_active) AND v_paused THEN
    IF TG_OP = 'UPDATE' AND NOT v_status_change THEN
      RAISE EXCEPTION 'Sign-ups for this session are paused, so you can''t add more people right now. You can still make your group smaller.'
        USING ERRCODE = 'P0001';
    END IF;
    RAISE EXCEPTION 'Sign-ups for this session are paused right now'
      USING ERRCODE = 'P0001';
  END IF;

  -- --------------------------------------------------------------------------
  -- Capacity. The opportunity row is locked (above).
  -- --------------------------------------------------------------------------
  IF v_consumes AND NEW.status = ANY (c_active) AND v_cap IS NOT NULL THEN
    SELECT COALESCE(SUM(COALESCE(a.party_size, 1)), 0) + COALESCE(v_offline, 0) INTO v_taken  -- 036: + offline
    FROM public.applications a
    WHERE a.opportunity_id = NEW.opportunity_id
      AND a.status = ANY (c_taking_a_place)
      AND a.id <> NEW.id;

    -- v_left = the biggest this sign-up can be.
    v_left := GREATEST(v_cap - v_taken, 0);

    IF v_party > v_left THEN
      -- 036: a volunteer making their group bigger gets the number they can
      -- actually pick, including themselves.
      IF TG_OP = 'UPDATE' AND NOT v_status_change AND v_is_volunteer THEN
        IF v_left <= COALESCE(OLD.party_size, 1) THEN
          RAISE EXCEPTION 'This session is now full, so you can''t add more people. You can still make your group smaller.'
            USING ERRCODE = 'P0001';
        END IF;
        RAISE EXCEPTION 'You can bring up to % people (including you)', v_left
          USING ERRCODE = 'P0001';
      END IF;
      IF v_left = 0 THEN
        RAISE EXCEPTION 'This session is full' USING ERRCODE = 'P0001';
      END IF;
      RAISE EXCEPTION 'Only % spot% left for this session (this sign-up is for % %)',
        v_left, CASE WHEN v_left = 1 THEN '' ELSE 's' END,
        v_party, CASE WHEN v_party = 1 THEN 'person' ELSE 'people' END
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_application_rules() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Series generation: same as 035, plus allow_overflow and signups_paused.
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
      allow_overflow, signups_paused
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
      COALESCE((v_series.template->>'signups_paused')::BOOLEAN, false)
    );

    v_inserted_count := v_inserted_count + 1;
  END LOOP;

  RETURN v_inserted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_series_occurrences(uuid,date,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_series_occurrences(uuid,date,integer) TO authenticated;

COMMIT;
