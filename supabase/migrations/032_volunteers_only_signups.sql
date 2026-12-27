-- 032: Only volunteer accounts can sign up for opportunities.
--
-- Before this, any signed-in account could insert an application for itself,
-- so a charity coordinator who opened an opportunity (even their own) could
-- "Offer to Help" and appear in the sign-up list under their own name. The
-- app now hides that button for charity accounts; this is the database-side
-- guarantee.
--
-- Same convention as 025/027/029: only end-user traffic is gated
-- (auth.role() = 'authenticated'); the SQL editor and service_role pass.
--
-- Safe to re-run.

CREATE OR REPLACE FUNCTION public.enforce_volunteer_only_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT auth.role()) IS DISTINCT FROM 'authenticated' THEN
    RETURN NEW;
  END IF;

  -- New sign-ups, and re-applying after withdrawing (cancelled -> live).
  IF TG_OP = 'INSERT'
     OR (OLD.status = 'cancelled' AND NEW.status IS DISTINCT FROM 'cancelled') THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = NEW.volunteer_id AND role = 'volunteer'
    ) THEN
      RAISE EXCEPTION 'Only volunteer accounts can sign up for opportunities'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_volunteer_only_signup() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_volunteer_only_signup_trigger ON public.applications;
CREATE TRIGGER enforce_volunteer_only_signup_trigger
  BEFORE INSERT OR UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.enforce_volunteer_only_signup();

-- Clean up sign-ups that charity accounts already made before this rule
-- existed (e.g. a coordinator testing their own opportunity).
DELETE FROM public.applications a
USING public.profiles p
WHERE p.id = a.volunteer_id
  AND p.role = 'charity';
