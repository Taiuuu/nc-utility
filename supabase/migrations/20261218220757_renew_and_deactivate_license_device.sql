CREATE OR REPLACE FUNCTION public.renew_license_device(
  p_license_id uuid,
  p_fingerprint_hash text,
  p_app_version text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_license public.licenses%ROWTYPE;
  v_device public.devices%ROWTYPE;
  v_app_version text := NULLIF(left(btrim(p_app_version), 40), '');
  v_features jsonb;
  v_plan_code text;
  v_plan_name text;
  v_now timestamptz := now();
BEGIN
  IF p_fingerprint_hash IS NULL OR p_fingerprint_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'Invalid device fingerprint';
  END IF;

  -- The license lock serializes renewals with administrative changes and device removal.
  SELECT licenses.*
    INTO v_license
    FROM public.licenses AS licenses
    WHERE licenses.id = p_license_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('result', 'invalid_license');
  END IF;
  IF v_license.status = 'revoked' THEN
    RETURN jsonb_build_object('result', 'revoked');
  END IF;
  IF v_license.status = 'suspended' THEN
    RETURN jsonb_build_object('result', 'suspended');
  END IF;
  IF v_license.expires_at IS NOT NULL AND v_license.expires_at <= v_now THEN
    RETURN jsonb_build_object('result', 'expired');
  END IF;

  SELECT devices.*
    INTO v_device
    FROM public.devices AS devices
    WHERE devices.license_id = v_license.id
      AND devices.fingerprint_hash = p_fingerprint_hash
    FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('result', 'device_not_found');
  END IF;
  IF v_device.status = 'revoked' THEN
    RETURN jsonb_build_object('result', 'device_revoked');
  END IF;

  UPDATE public.devices AS devices
    SET last_seen_at = v_now,
        app_version = COALESCE(v_app_version, devices.app_version)
    WHERE devices.id = v_device.id;

  SELECT plans.code, plans.name
    INTO v_plan_code, v_plan_name
    FROM public.plans AS plans
    WHERE plans.id = v_license.plan_id;

  SELECT COALESCE(
      jsonb_agg(plan_features.feature_code ORDER BY plan_features.feature_code),
      '[]'::jsonb
    )
    INTO v_features
    FROM public.plan_features AS plan_features
    WHERE plan_features.plan_id = v_license.plan_id;

  -- Renewals intentionally do not append audit rows to keep daily traffic lightweight.
  RETURN jsonb_build_object(
    'result', 'ok',
    'license', jsonb_build_object(
      'id', v_license.id,
      'plan_code', v_plan_code,
      'plan_name', v_plan_name,
      'features', v_features,
      'expires_at', v_license.expires_at
    ),
    'device_id', v_device.id
  );
END;
$$;

COMMENT ON FUNCTION public.renew_license_device(uuid, text, text) IS
  'Revalidates the license and active device, refreshes last_seen_at and current plan data without writing audit rows.';

REVOKE ALL ON FUNCTION public.renew_license_device(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.renew_license_device(uuid, text, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.deactivate_license_device(
  p_license_id uuid,
  p_fingerprint_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_license public.licenses%ROWTYPE;
  v_device public.devices%ROWTYPE;
  v_deactivation_count bigint;
  v_now timestamptz := now();
BEGIN
  IF p_fingerprint_hash IS NULL OR p_fingerprint_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'Invalid device fingerprint';
  END IF;

  -- Locking the license serializes deactivation-count checks for this license.
  SELECT licenses.*
    INTO v_license
    FROM public.licenses AS licenses
    WHERE licenses.id = p_license_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('result', 'invalid_license');
  END IF;

  SELECT devices.*
    INTO v_device
    FROM public.devices AS devices
    WHERE devices.license_id = v_license.id
      AND devices.fingerprint_hash = p_fingerprint_hash
    FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('result', 'ok', 'deactivated', false);
  END IF;

  SELECT count(*)
    INTO v_deactivation_count
    FROM public.audit_log AS audit
    WHERE audit.action = 'license.deactivate'
      AND audit.entity_type = 'license'
      AND audit.entity_id = v_license.id::text
      AND audit.created_at >= v_now - interval '30 days';

  IF v_deactivation_count >= 3 THEN
    RETURN jsonb_build_object('result', 'too_many_deactivations');
  END IF;

  DELETE FROM public.devices AS devices
    WHERE devices.id = v_device.id;

  INSERT INTO public.audit_log (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    NULL,
    'license.deactivate',
    'license',
    v_license.id::text,
    jsonb_build_object('device_id', v_device.id::text)
  );

  RETURN jsonb_build_object('result', 'ok', 'deactivated', true);
END;
$$;

COMMENT ON FUNCTION public.deactivate_license_device(uuid, text) IS
  'Deletes a matching device and audits its UUID, with a limit of three successful deactivations per license in 30 days.';

REVOKE ALL ON FUNCTION public.deactivate_license_device(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deactivate_license_device(uuid, text)
  TO service_role;