-- 040: Approve charity coordinators from the Supabase Table Editor.
--
-- Until now, approving a charity sign-up meant running
--   SELECT admin_approve_charity_access('<request-id>');
-- in the SQL editor. Now you can also:
--
--   1. Open Table Editor -> pending_charity_applications to see who's waiting
--      (organisation, email, name, phone, when they applied).
--   2. Open Table Editor -> charity_access_requests, find the row and change
--      `status` from pending to approved (or rejected). Saving it does the
--      rest: an approved account becomes a charity coordinator at once.
--
-- Only the dashboard / service role can do this: the app's users have no
-- way to update charity_access_requests (027), and the trigger ignores
-- signed-in app traffic anyway.
--
-- Safe to re-run.

BEGIN;

CREATE OR REPLACE FUNCTION public.apply_charity_access_decision()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Never on behalf of a signed-in app user.
  IF (SELECT auth.role()) = 'authenticated' THEN
    RAISE EXCEPTION 'Charity applications are reviewed by the SEVA team' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('approved', 'rejected') THEN
    NEW.reviewed_at := COALESCE(NEW.reviewed_at, NOW());
    IF NEW.status = 'approved' THEN
      UPDATE public.profiles SET role = 'charity' WHERE id = NEW.user_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_charity_access_decision() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS apply_charity_access_decision_trigger ON public.charity_access_requests;
CREATE TRIGGER apply_charity_access_decision_trigger
  BEFORE UPDATE OF status ON public.charity_access_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.apply_charity_access_decision();

-- Who's waiting, newest first. Dashboard only: every grant to app users is
-- revoked below, so no signed-in user (or anyone with the public key) can
-- read it through the API.
DROP VIEW IF EXISTS public.pending_charity_applications;
CREATE VIEW public.pending_charity_applications AS
SELECT
  r.id            AS request_id,
  r.requested_org_name AS organisation,
  COALESCE(r.contact_email, u.email) AS email,
  p.full_name     AS name,
  p.phone,
  r.created_at    AS applied_at
FROM public.charity_access_requests r
JOIN auth.users u ON u.id = r.user_id
LEFT JOIN public.profiles p ON p.id = r.user_id
WHERE r.status = 'pending'
ORDER BY r.created_at DESC;

REVOKE ALL ON public.pending_charity_applications FROM PUBLIC, anon, authenticated;

COMMIT;
