-- 043: Blocking, and deleting a coordinator account in the app.
--
-- (Apple App Review 1.2 asks for blocking; 5.1.1(v) for in-app deletion.)
--
-- hidden_charities   a volunteer hides a charity: its opportunities and
--                    items no longer show for them. Only they can see or
--                    change their own list.
-- charity_blocks     a coordinator blocks a volunteer: the volunteer can no
--                    longer sign up for that charity's sessions or pledge to
--                    its items (enforced below), and the charity's posts are
--                    hidden for them. The coordinator manages the list; the
--                    volunteer can read only rows about themselves.
-- Both can be undone (delete the row).
--
-- delete_charity_account()  deletes the caller's charity and account: the
--   charity, its sessions, series, sponsorship items, bank details, and every
--   sign-up and pledge to them, then the login itself (everything cascades
--   from auth.users). Like delete_volunteer_account (030), the app removes the
--   photos through the Storage API first and this refuses to run while any
--   remain.
--
-- Also re-creates enforce_application_rules (041) and enforce_pledge_capacity
-- (038) with the block check, marked 043. Safe to re-run.

BEGIN;

-- ---------------------------------------------------------------------------
-- Volunteers hiding charities
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hidden_charities (
  volunteer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  charity_id   UUID NOT NULL REFERENCES public.charities(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (volunteer_id, charity_id)
);
ALTER TABLE public.hidden_charities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hidden_charities FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.hidden_charities TO authenticated;

DROP POLICY IF EXISTS hidden_charities_own ON public.hidden_charities;
CREATE POLICY hidden_charities_own ON public.hidden_charities
  FOR ALL TO authenticated
  USING (volunteer_id = (SELECT auth.uid()))
  WITH CHECK (volunteer_id = (SELECT auth.uid()));

-- ---------------------------------------------------------------------------
-- Charities blocking volunteers
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.charity_blocks (
  charity_id   UUID NOT NULL REFERENCES public.charities(id) ON DELETE CASCADE,
  volunteer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (charity_id, volunteer_id)
);
ALTER TABLE public.charity_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.charity_blocks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.charity_blocks TO authenticated;

DROP POLICY IF EXISTS charity_blocks_select ON public.charity_blocks;
CREATE POLICY charity_blocks_select ON public.charity_blocks
  FOR SELECT TO authenticated
  USING (
    volunteer_id = (SELECT auth.uid())
    OR EXISTS (SELECT 1 FROM public.charities c WHERE c.id = charity_id AND c.owner_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS charity_blocks_insert ON public.charity_blocks;
CREATE POLICY charity_blocks_insert ON public.charity_blocks
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.charities c WHERE c.id = charity_id AND c.owner_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS charity_blocks_delete ON public.charity_blocks;
CREATE POLICY charity_blocks_delete ON public.charity_blocks
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.charities c WHERE c.id = charity_id AND c.owner_id = (SELECT auth.uid())));

-- ---------------------------------------------------------------------------
-- Sign-up rules (041) + block check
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
  v_undo_reject   BOOLEAN;  -- 041

  v_opp_status    TEXT;
  v_signup_mode   TEXT;
  v_cap           INT;
  v_owner_id      UUID;
  v_charity_id    UUID;     -- 043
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

  -- 041: undoing a rejection puts the sign-up back to "waiting for review",
  -- which holds no place, so it needs no room (accepting it later does).
  v_undo_reject := TG_OP = 'UPDATE' AND OLD.status = 'rejected' AND NEW.status = 'pending'
    AND NEW.party_size IS NOT DISTINCT FROM COALESCE(OLD.party_size, 1);

  v_consumes := (TG_OP = 'INSERT'
    OR (v_status_change AND NEW.status = ANY (c_active))
    OR v_party > COALESCE(OLD.party_size, 1))
    AND NOT v_undo_reject;

  -- 036: the limit is the upper limit when extra volunteers are welcome
  -- (NULL = no limit), otherwise the target.
  IF v_consumes THEN
    SELECT o.status, o.signup_mode,
           CASE WHEN o.allow_overflow THEN o.max_volunteers ELSE COALESCE(o.max_volunteers, o.target_volunteers) END,
           c.owner_id, o.signups_paused, o.offline_signups, o.charity_id
      INTO v_opp_status, v_signup_mode, v_cap, v_owner_id, v_paused, v_offline, v_charity_id
    FROM public.opportunities o
    JOIN public.charities c ON c.id = o.charity_id
    WHERE o.id = NEW.opportunity_id
    FOR NO KEY UPDATE OF o;
  ELSE
    SELECT o.status, o.signup_mode,
           CASE WHEN o.allow_overflow THEN o.max_volunteers ELSE COALESCE(o.max_volunteers, o.target_volunteers) END,
           c.owner_id, o.signups_paused, o.offline_signups, o.charity_id
      INTO v_opp_status, v_signup_mode, v_cap, v_owner_id, v_paused, v_offline, v_charity_id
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
    -- 043: a charity that has blocked this volunteer.
    IF EXISTS (SELECT 1 FROM public.charity_blocks b
               WHERE b.charity_id = v_charity_id AND b.volunteer_id = NEW.volunteer_id) THEN
      RAISE EXCEPTION 'Sign-ups for this charity aren''t available on your account' USING ERRCODE = 'P0001';
    END IF;
    NEW.status := v_initial;

  ELSIF NOT v_status_change THEN
    NULL;

  ELSIF v_is_volunteer AND OLD.status = ANY (c_active) AND NEW.status = 'cancelled' THEN
    NULL;  -- withdraw

  ELSIF v_is_owner AND OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected') THEN
    NULL;  -- coordinator decision

  ELSIF v_is_owner AND v_undo_reject THEN
    NULL;  -- 041: coordinator undoes a rejection made by mistake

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
-- Pledge rules (038) + block check
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_pledge_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_quantity_needed INT;
  v_total_cost NUMERIC;
  v_item_status TEXT;
  v_pledged NUMERIC;
  v_left NUMERIC;
  v_amount NUMERIC;
  v_min NUMERIC;
  v_charity_id UUID;  -- 043
BEGIN
  -- Lock the item so concurrent pledges queue instead of racing (021).
  SELECT quantity_needed, total_cost, status, charity_id
  INTO v_quantity_needed, v_total_cost, v_item_status, v_charity_id
  FROM sponsorship_items
  WHERE id = NEW.item_id
  FOR UPDATE;

  IF v_quantity_needed IS NULL THEN
    RAISE EXCEPTION 'Sponsorship item not found';
  END IF;

  IF v_item_status NOT IN ('open', 'fully_pledged') THEN
    RAISE EXCEPTION 'This item is no longer accepting pledges';
  END IF;

  -- 043: a charity that has blocked this volunteer.
  IF EXISTS (SELECT 1 FROM charity_blocks b
             WHERE b.charity_id = v_charity_id AND b.volunteer_id = NEW.volunteer_id) THEN
    RAISE EXCEPTION 'Pledges to this charity aren''t available on your account' USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_pledged
  FROM pledges
  WHERE item_id = NEW.item_id
    AND status IN ('pledged', 'transfer_claimed', 'received');

  v_left := GREATEST(v_total_cost - v_pledged, 0);

  -- The money given. An app that only sends a quantity gets that share.
  v_amount := ROUND(COALESCE(
    NEW.amount,
    FLOOR(NEW.quantity::NUMERIC * v_total_cost * 100 / v_quantity_needed) / 100
  ), 2);

  IF v_left <= 0 THEN
    RAISE EXCEPTION 'Only £0.00 left (requested £%)', to_char(v_amount, 'FM999990.00')
      USING ERRCODE = 'P0001';
  END IF;

  IF v_amount > v_left THEN
    RAISE EXCEPTION 'Only £% left (requested £%)', to_char(v_left, 'FM999990.00'), to_char(v_amount, 'FM999990.00')
      USING ERRCODE = 'P0001';
  END IF;

  v_min := LEAST(1.00, v_left);
  IF v_amount < v_min THEN
    RAISE EXCEPTION 'The smallest pledge is £%', to_char(v_min, 'FM999990.00')
      USING ERRCODE = 'P0001';
  END IF;

  NEW.amount := v_amount;
  NEW.quantity := GREATEST(ROUND(v_amount * v_quantity_needed / v_total_cost, 4), 0.0001);
  NEW.status := 'pledged';
  NEW.claimed_at := NULL;
  NEW.received_at := NULL;
  NEW.created_at := NOW();

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_pledge_capacity() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Delete a coordinator account and its charity
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_charity_account()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller UUID := (SELECT auth.uid());
  v_charity UUID;
BEGIN
  IF caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  SELECT id INTO v_charity FROM public.charities WHERE owner_id = caller;
  IF v_charity IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No charity on this account');
  END IF;

  -- The app removes photos first (Storage API); refuse while any remain.
  IF EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE (o.bucket_id = 'avatars' AND (storage.foldername(o.name))[1] = caller::text)
       OR (o.bucket_id = 'opportunity-photos' AND (storage.foldername(o.name))[1] = v_charity::text)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Some photos could not be removed. Please try again.');
  END IF;

  -- Charity, sessions, series, items, bank details, sign-ups and pledges
  -- all cascade from the account.
  DELETE FROM auth.users WHERE id = caller;

  RETURN jsonb_build_object('success', true);
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'delete_charity_account failed for %: %', caller, SQLERRM;
    RETURN jsonb_build_object('success', false, 'error', 'Could not delete account');
END;
$$;

REVOKE ALL ON FUNCTION public.delete_charity_account() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_charity_account() TO authenticated;

COMMIT;
