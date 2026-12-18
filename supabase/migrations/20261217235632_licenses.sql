CREATE TABLE public.licenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key_hash text NOT NULL UNIQUE
    CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  key_hint text NOT NULL
    CHECK (key_hint ~ '^[A-Z0-9]{4}$'),
  customer_id uuid REFERENCES public.customers(id) ON DELETE RESTRICT,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'revoked')),
  duration_days integer
    CHECK (duration_days IS NULL OR duration_days > 0),
  issued_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz,
  expires_at timestamptz
    CHECK (expires_at IS NULL OR expires_at >= issued_at),
  max_devices smallint NOT NULL DEFAULT 1
    CHECK (max_devices BETWEEN 1 AND 10),
  notes text
    CHECK (notes IS NULL OR char_length(notes) <= 4000),
  revoked_at timestamptz,
  revoked_reason text
    CHECK (revoked_reason IS NULL OR char_length(revoked_reason) <= 500),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT licenses_revocation_consistency_check
    CHECK ((status = 'revoked') = (revoked_at IS NOT NULL))
);

CREATE INDEX licenses_customer_id_idx ON public.licenses (customer_id);
CREATE INDEX licenses_plan_id_idx ON public.licenses (plan_id);
CREATE INDEX licenses_status_idx ON public.licenses (status);
CREATE INDEX licenses_expires_at_idx ON public.licenses (expires_at);

CREATE TRIGGER licenses_set_updated_at
  BEFORE UPDATE ON public.licenses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.licenses ENABLE ROW LEVEL SECURITY;

-- License creation must happen in Edge Functions, where the key hash pepper is held.
-- Column-level UPDATE prevents even an authenticated admin from changing key identity or audit timestamps.
REVOKE ALL ON TABLE public.licenses FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public.licenses TO authenticated;
GRANT UPDATE (customer_id, plan_id, status, duration_days, expires_at, max_devices, notes, revoked_at, revoked_reason)
  ON TABLE public.licenses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.licenses TO service_role;

CREATE POLICY licenses_select_admin
  ON public.licenses FOR SELECT TO authenticated
  USING (public.is_admin());
CREATE POLICY licenses_update_admin
  ON public.licenses FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
CREATE POLICY licenses_delete_admin
  ON public.licenses FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.license_is_valid(p_status text, p_expires_at timestamptz)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT COALESCE(
    p_status = 'active' AND (p_expires_at IS NULL OR p_expires_at > now()),
    false
  );
$$;

COMMENT ON FUNCTION public.license_is_valid(text, timestamptz) IS
  'Checks derived license validity; execution is restricted to trusted server-side Edge Functions.';

REVOKE EXECUTE ON FUNCTION public.license_is_valid(text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.license_is_valid(text, timestamptz) TO service_role;