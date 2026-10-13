-- ============================================================================
-- MIGRATION: 031_sponsorship_fixes.sql
-- Purpose: Close the gaps found in the sponsorship feature audit.
--
--   1. Bank details move off `charities` into `charity_bank_details`, which
--      only the owning coordinator can read. Closes the gap documented in
--      SECURITY.md (test 4b): the wide-open charities_select policy exposed
--      the raw bank columns to every signed-in user. Volunteers keep reading
--      them only through get_bank_details().
--   2. Pledge amount and initial status are set by the database, not the
--      client. Previously a crafted insert could reserve a whole item for 1p
--      or create a pledge that was already 'received'.
--   3. Closed/fulfilled items no longer accept pledges.
--   4. Quantity and cost are locked once an item has live pledges, so the
--      unit price a volunteer pledged at can't change underneath them.
--   5. The charity owner may confirm an 'expired' pledge as received, for
--      volunteers whose transfer arrives after the 48h window.
--   6. Closed items stay readable, so a volunteer's existing pledge on an item
--      the charity has since closed still shows its title and charity.
-- ============================================================================


-- ============================================================================
-- 1. charity_bank_details
-- ============================================================================
CREATE TABLE IF NOT EXISTS charity_bank_details (
  charity_id UUID PRIMARY KEY REFERENCES charities(id) ON DELETE CASCADE,
  bank_account_name TEXT NOT NULL,
  bank_sort_code TEXT NOT NULL, -- formatted '00-00-00'
  bank_account_number TEXT NOT NULL, -- 8 digits
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE charity_bank_details ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE charity_bank_details FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE charity_bank_details TO authenticated;

DROP POLICY IF EXISTS charity_bank_details_owner ON charity_bank_details;
CREATE POLICY charity_bank_details_owner ON charity_bank_details
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM charities c WHERE c.id = charity_id AND c.owner_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM charities c WHERE c.id = charity_id AND c.owner_id = auth.uid())
  );

-- Carry existing details across, then drop the exposed columns. Guarded so the
-- migration can be re-run after the columns are gone.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'charities'
               AND column_name = 'bank_account_number') THEN
    INSERT INTO charity_bank_details (charity_id, bank_account_name, bank_sort_code, bank_account_number)
    SELECT id, bank_account_name, bank_sort_code, bank_account_number
    FROM charities
    WHERE bank_account_name IS NOT NULL
      AND bank_sort_code IS NOT NULL
      AND bank_account_number IS NOT NULL
    ON CONFLICT (charity_id) DO NOTHING;

    ALTER TABLE charities DROP COLUMN bank_account_name;
    ALTER TABLE charities DROP COLUMN bank_sort_code;
    ALTER TABLE charities DROP COLUMN bank_account_number;
  END IF;
END;
$$;

-- Same signatures as before (018/021), so existing grants are preserved.
CREATE OR REPLACE FUNCTION get_bank_details(p_charity_id UUID)
RETURNS TABLE (
  bank_account_name TEXT,
  bank_sort_code TEXT,
  bank_account_number TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pledges p
    JOIN sponsorship_items si ON si.id = p.item_id
    WHERE si.charity_id = p_charity_id
      AND p.volunteer_id = auth.uid()
      AND p.status IN ('pledged', 'transfer_claimed')
  ) THEN
    RAISE EXCEPTION 'Not authorized to view bank details for this charity';
  END IF;

  RETURN QUERY
  SELECT b.bank_account_name, b.bank_sort_code, b.bank_account_number
  FROM charity_bank_details b
  WHERE b.charity_id = p_charity_id;
END;
$$;

CREATE OR REPLACE FUNCTION charity_accepts_sponsorship(p_charity_id UUID)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = 'public'
STABLE
AS $$
  SELECT EXISTS (SELECT 1 FROM charity_bank_details WHERE charity_id = p_charity_id);
$$;


-- ============================================================================
-- 2 + 3. Pledge insert: capacity (unchanged from 021), plus the item must
-- still be accepting pledges, and amount/status/timestamps are set here
-- rather than trusted from the client.
--
-- The amount mirrors computePledgeAmount() in src/lib/sponsorship-math.ts:
-- the pledged share of total_cost, floored to the penny, minimum 1p.
-- ============================================================================
CREATE OR REPLACE FUNCTION enforce_pledge_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_quantity_needed INT;
  v_total_cost NUMERIC;
  v_item_status TEXT;
  v_already_pledged BIGINT;
  v_remaining BIGINT;
BEGIN
  -- Lock the parent item row so concurrent inserts on the same item
  -- serialize instead of racing past each other.
  SELECT quantity_needed, total_cost, status
  INTO v_quantity_needed, v_total_cost, v_item_status
  FROM sponsorship_items
  WHERE id = NEW.item_id
  FOR UPDATE;

  IF v_quantity_needed IS NULL THEN
    RAISE EXCEPTION 'Sponsorship item not found';
  END IF;

  IF v_item_status NOT IN ('open', 'fully_pledged') THEN
    RAISE EXCEPTION 'This item is no longer accepting pledges';
  END IF;

  SELECT COALESCE(SUM(quantity), 0) INTO v_already_pledged
  FROM pledges
  WHERE item_id = NEW.item_id
    AND status IN ('pledged', 'transfer_claimed', 'received');

  v_remaining := v_quantity_needed - v_already_pledged;

  IF NEW.quantity > v_remaining THEN
    RAISE EXCEPTION 'Only % left (requested %)', v_remaining, NEW.quantity
      USING ERRCODE = 'P0001';
  END IF;

  NEW.amount := GREATEST(0.01, FLOOR(NEW.quantity::NUMERIC * v_total_cost * 100 / v_quantity_needed) / 100);
  NEW.status := 'pledged';
  NEW.claimed_at := NULL;
  NEW.received_at := NULL;
  NEW.created_at := NOW();

  RETURN NEW;
END;
$$;


-- ============================================================================
-- 4. Lock quantity and cost once an item has live pledges.
-- ============================================================================
CREATE OR REPLACE FUNCTION enforce_sponsorship_item_edit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF NEW.quantity_needed IS DISTINCT FROM OLD.quantity_needed
     OR NEW.total_cost IS DISTINCT FROM OLD.total_cost THEN
    -- Same lock the pledge insert takes, so an in-flight pledge is counted.
    PERFORM 1 FROM sponsorship_items WHERE id = OLD.id FOR UPDATE;

    IF EXISTS (
      SELECT 1 FROM pledges
      WHERE item_id = OLD.id
        AND status IN ('pledged', 'transfer_claimed', 'received')
    ) THEN
      RAISE EXCEPTION 'This item already has pledges, so its quantity and cost can no longer be changed. Close it and create a new item instead.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION enforce_sponsorship_item_edit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_sponsorship_item_edit_trigger ON sponsorship_items;
CREATE TRIGGER enforce_sponsorship_item_edit_trigger
BEFORE UPDATE ON sponsorship_items
FOR EACH ROW
EXECUTE FUNCTION enforce_sponsorship_item_edit();


-- ============================================================================
-- 5. Pledge status transitions: as 022, plus the charity owner may move
-- expired -> received when a transfer lands after the 48h window. The
-- quantity was released on expiry, so this can take an item over its target;
-- that is accurate (the money did arrive) and the progress view clamps
-- quantity_remaining at 0.
-- ============================================================================
CREATE OR REPLACE FUNCTION enforce_pledge_status_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  is_volunteer BOOLEAN := (OLD.volunteer_id = auth.uid());
  is_charity_owner BOOLEAN := EXISTS (
    SELECT 1 FROM sponsorship_items si
    JOIN charities c ON c.id = si.charity_id
    WHERE si.id = OLD.item_id AND c.owner_id = auth.uid()
  );
BEGIN
  IF NEW.item_id IS DISTINCT FROM OLD.item_id
    OR NEW.volunteer_id IS DISTINCT FROM OLD.volunteer_id
    OR NEW.quantity IS DISTINCT FROM OLD.quantity
    OR NEW.amount IS DISTINCT FROM OLD.amount
    OR NEW.reference IS DISTINCT FROM OLD.reference
    OR NEW.gift_aid IS DISTINCT FROM OLD.gift_aid
    OR NEW.gift_aid_full_name IS DISTINCT FROM OLD.gift_aid_full_name
    OR NEW.gift_aid_address IS DISTINCT FROM OLD.gift_aid_address
    OR NEW.gift_aid_postcode IS DISTINCT FROM OLD.gift_aid_postcode
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'Only the status of a pledge may be updated';
  END IF;

  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'pledged' AND NEW.status = 'expired'
     AND OLD.created_at < NOW() - INTERVAL '48 hours' THEN
    RETURN NEW;
  END IF;

  IF is_volunteer AND OLD.status = 'pledged' AND NEW.status IN ('transfer_claimed', 'cancelled') THEN
    IF NEW.status = 'transfer_claimed' THEN
      NEW.claimed_at := NOW();
    END IF;
    RETURN NEW;
  END IF;

  IF is_charity_owner AND OLD.status IN ('pledged', 'transfer_claimed') AND NEW.status IN ('received', 'cancelled') THEN
    IF NEW.status = 'received' THEN
      NEW.received_at := NOW();
    END IF;
    RETURN NEW;
  END IF;

  IF is_charity_owner AND OLD.status = 'expired' AND NEW.status = 'received' THEN
    NEW.received_at := NOW();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid pledge status transition from % to %', OLD.status, NEW.status;
END;
$$;


-- ============================================================================
-- 6. Closed items stay readable. The volunteer browse screen already filters
-- them out; hiding the row itself blanked the item on existing pledges.
-- ============================================================================
DROP POLICY IF EXISTS sponsorship_items_select ON sponsorship_items;
CREATE POLICY sponsorship_items_select ON sponsorship_items
  FOR SELECT
  TO authenticated
  USING (true);
