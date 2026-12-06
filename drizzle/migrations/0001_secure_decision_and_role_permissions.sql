CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN _user_id IS NULL THEN false
    WHEN auth.role() = 'service_role' THEN EXISTS (
      SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
    )
    WHEN _user_id = (select auth.uid()) THEN EXISTS (
      SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
    )
    ELSE false
  END
$$;

REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.bootstrap_role(_role public.app_role)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := (select auth.uid());
BEGIN
  IF _uid IS NULL THEN
    RETURN 'unauthenticated';
  END IF;

  IF NOT public.has_role(_uid, 'admin'::public.app_role) THEN
    RETURN 'admin_required';
  END IF;

  IF _role NOT IN ('admin'::public.app_role, 'staff'::public.app_role) THEN
    RETURN 'invalid_role';
  END IF;

  INSERT INTO public.user_roles (user_id, role) VALUES (_uid, _role)
  ON CONFLICT (user_id, role) DO NOTHING;

  IF FOUND THEN
    RETURN 'granted';
  END IF;

  RETURN 'role_already_assigned';
END;
$$;

REVOKE ALL ON FUNCTION public.bootstrap_role(public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bootstrap_role(public.app_role) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.enforce_staff_decision_updates()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND (
       (TG_TABLE_NAME = 'visa_applications' AND NEW.status IS DISTINCT FROM OLD.status)
       OR
       (TG_TABLE_NAME = 'documents' AND (
         NEW.status IS DISTINCT FROM OLD.status
         OR NEW.staff_note IS DISTINCT FROM OLD.staff_note
       ))
     )
     AND NOT COALESCE(public.has_role((select auth.uid()), 'admin'::public.app_role), false)
     AND NOT COALESCE(public.has_role((select auth.uid()), 'staff'::public.app_role), false)
  THEN
    RAISE EXCEPTION 'Only staff or admins can change application or document review decisions.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS visa_applications_staff_decision_guard ON public.visa_applications;
CREATE TRIGGER visa_applications_staff_decision_guard
BEFORE UPDATE OF status ON public.visa_applications
FOR EACH ROW EXECUTE FUNCTION public.enforce_staff_decision_updates();

DROP TRIGGER IF EXISTS documents_staff_decision_guard ON public.documents;
CREATE TRIGGER documents_staff_decision_guard
BEFORE UPDATE OF status, staff_note ON public.documents
FOR EACH ROW EXECUTE FUNCTION public.enforce_staff_decision_updates();