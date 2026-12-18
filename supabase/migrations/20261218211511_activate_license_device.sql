CREATE OR REPLACE FUNCTION public.activate_license_device(
  p_key_hash text,
  p_fingerprint_hash text,
  p_device_name text,
  p_os_version text,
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
  v_device_name text := NULLIF(left(btrim(p_device_name), 120), '');
  v_os_version text := NULLIF(left(btrim(p_os_version), 120), '');
  v_app_version text := NULLIF(left(btrim(p_app_version), 40), '');
  v_active_count bigint;
  v_new_device boolean := false;
  v_features jsonb;
  v_plan_name text;
  v_now timestamptz := now();
BEGIN
  IF p_key_hash IS NULL OR p_key_hash !~ '^[0-9a-f]{64}$'
    OR p_fingerprint_hash IS NULL OR p_fingerprint_hash !~ '^[0-9a-f]{64}$'
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'Invalid activation input';
  END IF;

  -- Locking the license serializes device selection and capacity checks for this license.
  SELECT licenses.*
    INTO v_license
    FROM public.licenses AS licenses
    WHERE licenses.key_hash = p_key_hash
    FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('result', 'invalid_key');
  END IF;

  IF v_license.status = 'revoked' THEN
    RETURN jsonb_build_object('result', 'revoked');
  END IF;
  IF v_license.status = 'suspended' THEN
    RETURN jsonb_build_object('result', 'suspended');
  END IF;
  -- This is equivalent to the expiration predicate in public.license_is_valid().
  IF v_license.expires_at IS NOT NULL AND v_license.expires_at <= v_now THEN
    RETURN jsonb_build_object('result', 'expired');
  END IF;

  SELECT devices.*
    INTO v_device
    FROM public.devices AS devices
    WHERE devices.license_id = v_license.id
      AND devices.fingerprint_hash = p_fingerprint_hash
    FOR UPDATE;

  IF FOUND THEN
    IF v_device.status = 'revoked' THEN
      RETURN jsonb_build_object('result', 'device_revoked');
    END IF;

    UPDATE public.devices AS devices
      SET last_seen_at = v_now,
          device_name = COALESCE(v_device_name, devices.device_name),
          os_version = COALESCE(v_os_version, devices.os_version),
          app_version = COALESCE(v_app_version, devices.app_version)
      WHERE devices.id = v_device.id
      RETURNING devices.* INTO v_device;
  ELSE
    SELECT count(*)
      INTO v_active_count
      FROM public.devices AS devices
      WHERE devices.license_id = v_license.id
        AND devices.status = 'active';

    IF v_active_count >= v_license.max_devices THEN
      RETURN jsonb_build_object('result', 'device_limit');
    END IF;

    -- The trigger remains a backstop for writes outside this function.
    BEGIN
      INSERT INTO public.devices (
        license_id,
        fingerprint_hash,
        device_name,
        os_version,
        app_version
      )
      VALUES (
        v_license.id,
        p_fingerprint_hash,
        v_device_name,
        v_os_version,
        v_app_version
      )
      RETURNING * INTO v_device;
      v_new_device := true;
    EXCEPTION WHEN check_violation THEN
      RETURN jsonb_build_object('result', 'device_limit');
    END;
  END IF;

  -- Start a finite license only after a device has been successfully resolved.
  IF v_license.activated_at IS NULL THEN
    UPDATE public.licenses AS licenses
      SET activated_at = v_now,
          expires_at = CASE
            WHEN licenses.duration_days IS NOT NULL AND licenses.expires_at IS NULL
              THEN v_now + make_interval(days => licenses.duration_days)
            ELSE licenses.expires_at
          END
      WHERE licenses.id = v_license.id;
  END IF;

  SELECT licenses.*
    INTO v_license
    FROM public.licenses AS licenses
    WHERE licenses.id = v_license.id;

  SELECT plans.name
    INTO v_plan_name
    FROM public.plans AS plans
    WHERE plans.id = v_license.plan_id;

  SELECT COALESCE(jsonb_agg(plan_features.feature_code ORDER BY plan_features.feature_code), '[]'::jsonb)
    INTO v_features
    FROM public.plan_features AS plan_features
    WHERE plan_features.plan_id = v_license.plan_id;

  INSERT INTO public.audit_log (
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    NULL,
    'license.activate',
    'license',
    v_license.id::text,
    jsonb_build_object(
      'device_id', v_device.id::text,
      'new_device', v_new_device,
      'app_version', v_app_version
    )
  );

  RETURN jsonb_build_object(
    'result', 'ok',
    'license', jsonb_build_object(
      'id', v_license.id,
      'plan_code', (SELECT plans.code FROM public.plans AS plans WHERE plans.id = v_license.plan_id),
      'plan_name', v_plan_name,
      'features', v_features,
      'expires_at', v_license.expires_at
    ),
    'device_id', v_device.id,
    'new_device', v_new_device
  );
END;
$$;

COMMENT ON FUNCTION public.activate_license_device(text, text, text, text, text) IS
  'Atomically validates a license, resolves its device, starts the first-activation clock and audits successful activation.';

REVOKE ALL ON FUNCTION public.activate_license_device(text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_license_device(text, text, text, text, text)
  TO service_role;