-- 044: Pledge references show Gift Aid at a glance.
--
-- Before: every reference was 'SEVA-' + 4 characters, e.g. SEVA-4F7K.
-- Now:    YGA-4F7K  the donor ticked Gift Aid (UK taxpayer)
--         NGA-4F7K  no Gift Aid
--
-- This matches the YGA / NGA convention charities already use on bank
-- statements, so a treasurer can see which transfers to claim Gift Aid on
-- without opening the app. The four random characters keep every reference
-- unique, so transfers can still be matched to exactly one pledge. The donor's
-- name, address and postcode stay in the app (pledges.gift_aid_*), never on the
-- bank statement.
--
-- Existing SEVA-xxxx references are left as they are.
--
-- Safe to re-run.

BEGIN;

CREATE OR REPLACE FUNCTION public.generate_pledge_reference()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  chars TEXT := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  prefix TEXT;
  candidate TEXT;
  i INT;
  attempt INT := 0;
BEGIN
  IF NEW.reference IS NOT NULL THEN
    RETURN NEW;
  END IF;

  prefix := CASE WHEN COALESCE(NEW.gift_aid, false) THEN 'YGA-' ELSE 'NGA-' END;

  LOOP
    candidate := prefix;
    FOR i IN 1..4 LOOP
      candidate := candidate || substr(chars, floor(random() * length(chars))::int + 1, 1);
    END LOOP;

    EXIT WHEN NOT EXISTS (SELECT 1 FROM pledges WHERE reference = candidate);

    attempt := attempt + 1;
    IF attempt > 20 THEN
      RAISE EXCEPTION 'Could not generate a unique pledge reference after % attempts', attempt;
    END IF;
  END LOOP;

  NEW.reference := candidate;
  RETURN NEW;
END;
$$;

-- Trigger-only function: nobody calls it directly (as in 027).
REVOKE ALL ON FUNCTION public.generate_pledge_reference() FROM PUBLIC, anon, authenticated;

COMMIT;
