CREATE TABLE public.devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  license_id uuid NOT NULL REFERENCES public.licenses(id) ON DELETE CASCADE,
  fingerprint_hash text NOT NULL
    CHECK (fingerprint_hash ~ '^[0-9a-f]{64}$'),
  device_name text
    CHECK (device_name IS NULL OR char_length(device_name) <= 120),
  os_version text
    CHECK (os_version IS NULL OR char_length(os_version) <= 120),
  app_version text
    CHECK (app_version IS NULL OR char_length(app_version) <= 40),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'revoked')),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT devices_license_fingerprint_key UNIQUE (license_id, fingerprint_hash)
);

CREATE INDEX devices_license_id_idx ON public.devices (license_id);
CREATE INDEX devices_last_seen_at_idx ON public.devices (last_seen_at);

CREATE TRIGGER devices_set_updated_at
  BEFORE UPDATE ON public.devices
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Locking the license serializes concurrent activations so they cannot exceed max_devices.
CREATE OR REPLACE FUNCTION public.enforce_device_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_max_devices smallint;
  v_active_count bigint;
BEGIN
  IF NEW.status <> 'active' THEN
    RETURN NEW;
  END IF;

  SELECT licenses.max_devices
    INTO v_max_devices
    FROM public.licenses AS licenses
    WHERE licenses.id = NEW.license_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING
      ERRCODE = 'foreign_key_violation',
      MESSAGE = 'license not found while enforcing device limit';
  END IF;

  SELECT count(*)
    INTO v_active_count
    FROM public.devices AS devices
    WHERE devices.license_id = NEW.license_id
      AND devices.status = 'active'
      AND (TG_OP <> 'UPDATE' OR devices.id <> NEW.id);

  IF v_active_count >= v_max_devices THEN
    RAISE EXCEPTION USING
      ERRCODE = 'check_violation',
      MESSAGE = 'device limit reached';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.enforce_device_limit() IS
  'Serializes active device changes on the parent license to enforce max_devices under concurrent activations.';

REVOKE EXECUTE ON FUNCTION public.enforce_device_limit() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER devices_enforce_device_limit
  BEFORE INSERT OR UPDATE OF status, license_id ON public.devices
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_device_limit();

ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.devices FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public.devices TO authenticated;
GRANT UPDATE (status, device_name) ON TABLE public.devices TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.devices TO service_role;

CREATE POLICY devices_select_admin
  ON public.devices FOR SELECT TO authenticated
  USING (public.is_admin());
CREATE POLICY devices_update_admin
  ON public.devices FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
CREATE POLICY devices_delete_admin
  ON public.devices FOR DELETE TO authenticated
  USING (public.is_admin());