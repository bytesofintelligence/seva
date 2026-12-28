-- 038: Pledge any amount, not just whole items.
--
-- Before: a pledge was a whole number of items and the database worked out
-- the money from it. Now the money is what counts:
--
--   * pledges.amount is what the volunteer gives (at least £1, or whatever is
--     left if that's less), capped at what's still needed.
--   * pledges.quantity becomes the matching share of items, e.g. £10 toward
--     £3 meals = 3.3333 meals. Worked out here, never trusted from the app.
--   * sponsorship_item_progress counts money; its quantity_* columns are
--     derived from the money (so they can be fractional), and it gains
--     amount_remaining. "Fully pledged" / "fulfilled" mean the money is
--     covered.
--
-- Older app builds still send a whole quantity plus its amount; that keeps
-- working (the amount is used, the quantity recomputed).
--
-- Safe to re-run.

BEGIN;

-- The view reads pledges.quantity, so it goes before the column changes type.
DROP VIEW IF EXISTS public.sponsorship_item_progress;

ALTER TABLE public.pledges ALTER COLUMN quantity TYPE NUMERIC(12,4);

CREATE VIEW public.sponsorship_item_progress AS
WITH sums AS (
  SELECT
    si.id AS item_id,
    si.charity_id,
    si.quantity_needed,
    si.total_cost,
    COALESCE(SUM(CASE WHEN p.status IN ('pledged', 'transfer_claimed', 'received') THEN p.amount ELSE 0 END), 0) AS amount_pledged,
    COALESCE(SUM(CASE WHEN p.status = 'received' THEN p.amount ELSE 0 END), 0) AS amount_received
  FROM public.sponsorship_items si
  LEFT JOIN public.pledges p ON p.item_id = si.id
  GROUP BY si.id, si.charity_id, si.quantity_needed, si.total_cost
)
SELECT
  item_id,
  charity_id,
  ROUND(amount_pledged * quantity_needed / total_cost, 2) AS quantity_pledged,
  ROUND(amount_received * quantity_needed / total_cost, 2) AS quantity_received,
  amount_pledged::NUMERIC(10,2) AS amount_pledged,
  amount_received::NUMERIC(10,2) AS amount_received,
  ROUND(GREATEST(total_cost - amount_pledged, 0) * quantity_needed / total_cost, 2) AS quantity_remaining,
  GREATEST(total_cost - amount_pledged, 0)::NUMERIC(10,2) AS amount_remaining
FROM sums;

REVOKE ALL ON public.sponsorship_item_progress FROM PUBLIC, anon;
GRANT SELECT ON public.sponsorship_item_progress TO authenticated;

-- ---------------------------------------------------------------------------
-- New pledges: money in, share of items worked out, capped at what's left.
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
BEGIN
  -- Lock the item so concurrent pledges queue instead of racing (021).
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
-- Open <-> fully pledged follows the money (019, which read quantity).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_sponsorship_item_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_item_id UUID := COALESCE(NEW.item_id, OLD.item_id);
  v_remaining NUMERIC;
  v_current_status TEXT;
BEGIN
  SELECT status INTO v_current_status
  FROM sponsorship_items
  WHERE id = v_item_id;

  IF v_current_status IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_current_status NOT IN ('open', 'fully_pledged') THEN
    RETURN NULL;
  END IF;

  SELECT amount_remaining INTO v_remaining
  FROM sponsorship_item_progress
  WHERE item_id = v_item_id;

  IF v_remaining <= 0 AND v_current_status = 'open' THEN
    UPDATE sponsorship_items SET status = 'fully_pledged' WHERE id = v_item_id;
  ELSIF v_remaining > 0 AND v_current_status = 'fully_pledged' THEN
    UPDATE sponsorship_items SET status = 'open' WHERE id = v_item_id;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_sponsorship_item_status() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Fulfilled once the money has all arrived (019, which compared quantities).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_item_fulfilled(p_item_id UUID)
RETURNS void
LANGUAGE plpgsql
SET search_path = 'public'
AS $$
DECLARE
  v_total NUMERIC;
  v_received NUMERIC;
  v_outstanding_count INT;
BEGIN
  SELECT total_cost INTO v_total
  FROM sponsorship_items
  WHERE id = p_item_id;

  IF v_total IS NULL THEN
    RAISE EXCEPTION 'Sponsorship item not found';
  END IF;

  SELECT amount_received INTO v_received
  FROM sponsorship_item_progress
  WHERE item_id = p_item_id;

  SELECT COUNT(*) INTO v_outstanding_count
  FROM pledges
  WHERE item_id = p_item_id AND status IN ('pledged', 'transfer_claimed');

  IF v_outstanding_count > 0 THEN
    RAISE EXCEPTION 'Cannot mark fulfilled: % pledge(s) have not been received yet', v_outstanding_count;
  END IF;

  IF COALESCE(v_received, 0) < v_total THEN
    RAISE EXCEPTION 'Cannot mark fulfilled: only £% of £% received',
      to_char(COALESCE(v_received, 0), 'FM999990.00'), to_char(v_total, 'FM999990.00');
  END IF;

  UPDATE sponsorship_items SET status = 'fulfilled' WHERE id = p_item_id;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_item_fulfilled(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_item_fulfilled(UUID) TO authenticated;

COMMIT;
