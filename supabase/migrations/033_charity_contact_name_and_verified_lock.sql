-- 033: Charity point-of-contact name, and only admins can verify a charity.
--
-- A. charities.contact_name: the person volunteers can reach (e.g. "Priya").
--    It lives on the charity, not the coordinator's login, so a shared charity
--    login still has one clear point of contact, editable on the Org profile.
--    Backfilled from the owner's profile name.
--
-- B. charities.verified could be set by the charity itself: the owner's
--    UPDATE policy (025 charities_update_own) covers every column, and the
--    INSERT policy accepted a caller-supplied value. The app has no button for
--    it, but a direct API call could award the "✓ Verified" badge. End-user
--    writes now keep the existing value (and new charities start unverified);
--    admins set it from the SQL editor as before:
--      update charities set verified = true where id = '<charity-id>';
--
-- Same convention as 025/027/029/032: only end-user traffic is gated
-- (auth.role() = 'authenticated'); the SQL editor and service_role pass.
--
-- Safe to re-run.

-- A. Point of contact ---------------------------------------------------------
ALTER TABLE public.charities ADD COLUMN IF NOT EXISTS contact_name TEXT;

UPDATE public.charities c
SET contact_name = p.full_name
FROM public.profiles p
WHERE p.id = c.owner_id
  AND c.contact_name IS NULL
  AND p.full_name IS NOT NULL;

-- B. Verified is admin-only ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_charity_verified()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT auth.role()) IS DISTINCT FROM 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.verified := false;
  ELSE
    NEW.verified := OLD.verified;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_charity_verified() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS protect_charity_verified_trigger ON public.charities;
CREATE TRIGGER protect_charity_verified_trigger
  BEFORE INSERT OR UPDATE ON public.charities
  FOR EACH ROW EXECUTE FUNCTION public.protect_charity_verified();
