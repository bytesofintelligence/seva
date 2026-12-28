-- 037: "Not received" for pledges.
--
-- When a volunteer says they've sent the transfer (transfer_claimed) but the
-- money hasn't arrived, the coordinator can now mark it "not received"
-- instead of cancelling it. The pledge goes back to 'pledged' (so it still
-- holds its share of the item), and the volunteer's app asks them to check
-- the details and send it again.
--
-- pledges.not_received_at  when the coordinator last marked it not received.
--   * Set only by the trigger (clients can't write it).
--   * Restarts the 48-hour expiry clock: an unpaid pledge now expires 48h
--     after COALESCE(not_received_at, created_at), so going back to
--     'pledged' doesn't expire it on the spot.
--
-- Re-creates enforce_pledge_status_transition (031) and
-- expire_stale_pledges (018) with that one change each. Safe to re-run.

BEGIN;

ALTER TABLE public.pledges
  ADD COLUMN IF NOT EXISTS not_received_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.enforce_pledge_status_transition()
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

  -- 037: only this trigger sets not_received_at.
  NEW.not_received_at := OLD.not_received_at;

  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  -- 037: the 48h clock restarts when a transfer is marked not received.
  IF OLD.status = 'pledged' AND NEW.status = 'expired'
     AND COALESCE(OLD.not_received_at, OLD.created_at) < NOW() - INTERVAL '48 hours' THEN
    RETURN NEW;
  END IF;

  IF is_volunteer AND OLD.status = 'pledged' AND NEW.status IN ('transfer_claimed', 'cancelled') THEN
    IF NEW.status = 'transfer_claimed' THEN
      NEW.claimed_at := NOW();
    END IF;
    RETURN NEW;
  END IF;

  -- 037: "Not received": back to pledged, ask the volunteer to send it again.
  IF is_charity_owner AND OLD.status = 'transfer_claimed' AND NEW.status = 'pledged' THEN
    NEW.not_received_at := NOW();
    NEW.claimed_at := NULL;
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

REVOKE ALL ON FUNCTION public.enforce_pledge_status_transition() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.expire_stale_pledges()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = 'public'
AS $$
  UPDATE pledges
  SET status = 'expired'
  WHERE status = 'pledged'
    AND COALESCE(not_received_at, created_at) < NOW() - INTERVAL '48 hours';
$$;

REVOKE ALL ON FUNCTION public.expire_stale_pledges() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expire_stale_pledges() TO authenticated;

COMMIT;
