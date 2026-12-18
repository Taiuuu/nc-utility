BEGIN;

CREATE TEMP TABLE activate_license_test_results (
  case_name text PRIMARY KEY,
  result text NOT NULL
) ON COMMIT DROP;

DO $$
DECLARE
  v_plan_id uuid;
  v_result jsonb;
  v_license_id uuid;
  v_device_id uuid;
  v_activated_at timestamptz;
  v_expires_at timestamptz;
  v_current_last_seen_at timestamptz;
  v_feature_codes text[];
  v_rejected boolean;
  v_first_license_id uuid;
BEGIN
  SELECT plans.id
    INTO STRICT v_plan_id
    FROM public.plans AS plans
    WHERE plans.code = 'gaming';

  v_result := public.activate_license_device(
    repeat('0', 64), repeat('0', 64), NULL, NULL, NULL
  );
  IF v_result->>'result' <> 'invalid_key' OR v_result ? 'license' THEN
    RAISE EXCEPTION 'FAIL: nonexistent key did not return only invalid_key';
  END IF;
  INSERT INTO activate_license_test_results VALUES ('nonexistent key', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, status, revoked_at)
  VALUES (repeat('a', 64), 'REVA', v_plan_id, 'revoked', now());
  v_result := public.activate_license_device(repeat('a', 64), repeat('1', 64), NULL, NULL, NULL);
  IF v_result->>'result' <> 'revoked' OR v_result ? 'license' THEN
    RAISE EXCEPTION 'FAIL: revoked license result is incorrect';
  END IF;
  INSERT INTO activate_license_test_results VALUES ('revoked license', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, status)
  VALUES (repeat('b', 64), 'SUSP', v_plan_id, 'suspended');
  v_result := public.activate_license_device(repeat('b', 64), repeat('2', 64), NULL, NULL, NULL);
  IF v_result->>'result' <> 'suspended' OR v_result ? 'license' THEN
    RAISE EXCEPTION 'FAIL: suspended license result is incorrect';
  END IF;
  INSERT INTO activate_license_test_results VALUES ('suspended license', 'PASS');

  INSERT INTO public.licenses (
    key_hash, key_hint, plan_id, status, issued_at, activated_at, duration_days, expires_at
  )
  VALUES (
    repeat('c', 64), 'EXPI', v_plan_id, 'active', now() - interval '31 days',
    now() - interval '31 days', 30, now() - interval '1 second'
  );
  v_result := public.activate_license_device(repeat('c', 64), repeat('3', 64), NULL, NULL, NULL);
  IF v_result->>'result' <> 'expired' OR v_result ? 'license' THEN
    RAISE EXCEPTION 'FAIL: expired license result is incorrect';
  END IF;
  INSERT INTO activate_license_test_results VALUES ('expired license', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, duration_days, max_devices)
  VALUES (repeat('d', 64), 'FIRS', v_plan_id, 30, 1)
  RETURNING id INTO v_first_license_id;

  v_result := public.activate_license_device(
    repeat('d', 64), repeat('4', 64), '  Test PC  ', '  Test OS  ', '  1.0.0  '
  );
  IF v_result->>'result' <> 'ok' OR v_result->>'new_device' <> 'true' THEN
    RAISE EXCEPTION 'FAIL: first activation did not create an active device';
  END IF;
  v_license_id := (v_result#>>'{license,id}')::uuid;
  v_device_id := (v_result->>'device_id')::uuid;
  SELECT licenses.activated_at, licenses.expires_at
    INTO v_activated_at, v_expires_at
    FROM public.licenses AS licenses
    WHERE licenses.id = v_license_id;
  IF v_activated_at IS NULL
    OR abs(extract(epoch FROM (v_expires_at - (v_activated_at + interval '30 days')))) > 1
  THEN
    RAISE EXCEPTION 'FAIL: first activation did not set the 30-day clock';
  END IF;
  SELECT array_agg(plan_features.feature_code ORDER BY plan_features.feature_code)
    INTO v_feature_codes
    FROM public.plan_features AS plan_features
    WHERE plan_features.plan_id = v_plan_id;
  IF v_result#>'{license,features}' IS DISTINCT FROM to_jsonb(v_feature_codes) THEN
    RAISE EXCEPTION 'FAIL: plan features are not ordered by code';
  END IF;
  IF (SELECT count(*) FROM public.devices WHERE license_id = v_license_id) <> 1 THEN
    RAISE EXCEPTION 'FAIL: first activation did not create exactly one device';
  END IF;
  IF (SELECT device_name FROM public.devices WHERE id = v_device_id) <> 'Test PC'
    OR (SELECT os_version FROM public.devices WHERE id = v_device_id) <> 'Test OS'
    OR (SELECT app_version FROM public.devices WHERE id = v_device_id) <> '1.0.0'
  THEN
    RAISE EXCEPTION 'FAIL: optional device fields were not trimmed';
  END IF;
  INSERT INTO activate_license_test_results VALUES ('first activation and sorted features', 'PASS');

  UPDATE public.devices
    SET last_seen_at = now() - interval '1 minute'
    WHERE id = v_device_id;
  v_result := public.activate_license_device(
    repeat('d', 64), repeat('4', 64), NULL, NULL, NULL
  );
  SELECT devices.last_seen_at
    INTO v_current_last_seen_at
    FROM public.devices AS devices
    WHERE devices.id = v_device_id;
  IF v_result->>'result' <> 'ok'
    OR v_result->>'new_device' <> 'false'
    OR v_current_last_seen_at <= now() - interval '1 minute'
    OR (SELECT count(*) FROM public.devices WHERE license_id = v_license_id) <> 1
    OR (SELECT activated_at FROM public.licenses WHERE id = v_license_id) <> v_activated_at
    OR (SELECT expires_at FROM public.licenses WHERE id = v_license_id) <> v_expires_at
  THEN
    RAISE EXCEPTION 'FAIL: reinstall did not reuse the existing device and dates';
  END IF;
  INSERT INTO activate_license_test_results VALUES ('same fingerprint reinstall', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, max_devices)
  VALUES (repeat('e', 64), 'LIM1', v_plan_id, 1)
  RETURNING id INTO v_license_id;
  INSERT INTO public.devices (license_id, fingerprint_hash)
  VALUES (v_license_id, repeat('5', 64));
  v_result := public.activate_license_device(repeat('e', 64), repeat('6', 64), NULL, NULL, NULL);
  IF v_result->>'result' <> 'device_limit'
    OR (SELECT count(*) FROM public.devices WHERE license_id = v_license_id) <> 1
  THEN
    RAISE EXCEPTION 'FAIL: max_devices = 1 was exceeded';
  END IF;
  INSERT INTO activate_license_test_results VALUES ('device limit at one', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, max_devices)
  VALUES (repeat('f', 64), 'LIM2', v_plan_id, 2)
  RETURNING id INTO v_license_id;
  v_result := public.activate_license_device(repeat('f', 64), repeat('7', 64), NULL, NULL, NULL);
  IF v_result->>'result' <> 'ok' THEN
    RAISE EXCEPTION 'FAIL: first device at max_devices = 2 was rejected';
  END IF;
  v_result := public.activate_license_device(repeat('f', 64), repeat('8', 64), NULL, NULL, NULL);
  IF v_result->>'result' <> 'ok' THEN
    RAISE EXCEPTION 'FAIL: second device at max_devices = 2 was rejected';
  END IF;
  v_result := public.activate_license_device(repeat('f', 64), repeat('9', 64), NULL, NULL, NULL);
  IF v_result->>'result' <> 'device_limit'
    OR (SELECT count(*) FROM public.devices WHERE license_id = v_license_id) <> 2
  THEN
    RAISE EXCEPTION 'FAIL: third device at max_devices = 2 was not rejected';
  END IF;
  INSERT INTO activate_license_test_results VALUES ('device limit at two', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, max_devices)
  VALUES (repeat('1', 64), 'DREV', v_plan_id, 2)
  RETURNING id INTO v_license_id;
  INSERT INTO public.devices (license_id, fingerprint_hash, status)
  VALUES (v_license_id, repeat('a', 64), 'revoked');
  v_result := public.activate_license_device(repeat('1', 64), repeat('a', 64), NULL, NULL, NULL);
  IF v_result->>'result' <> 'device_revoked'
    OR (SELECT status FROM public.devices WHERE license_id = v_license_id) <> 'revoked'
  THEN
    RAISE EXCEPTION 'FAIL: revoked device was reactivated';
  END IF;
  INSERT INTO activate_license_test_results VALUES ('revoked device cannot reactivate', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, max_devices)
  VALUES (repeat('2', 64), 'FAIL', v_plan_id, 1)
  RETURNING id INTO v_license_id;
  INSERT INTO public.devices (license_id, fingerprint_hash)
  VALUES (v_license_id, repeat('b', 64));
  v_result := public.activate_license_device(repeat('2', 64), repeat('c', 64), NULL, NULL, NULL);
  IF v_result->>'result' <> 'device_limit'
    OR (SELECT activated_at FROM public.licenses WHERE id = v_license_id) IS NOT NULL
    OR (SELECT expires_at FROM public.licenses WHERE id = v_license_id) IS NOT NULL
  THEN
    RAISE EXCEPTION 'FAIL: failed activation started the license clock';
  END IF;
  INSERT INTO activate_license_test_results VALUES ('failed activation leaves clock unset', 'PASS');

  IF (SELECT count(*) FROM public.audit_log
      WHERE action = 'license.activate' AND entity_id = v_first_license_id::text) <> 2
    OR EXISTS (
      SELECT 1
      FROM public.audit_log AS audit
      JOIN public.licenses AS licenses ON licenses.id::text = audit.entity_id
      JOIN public.devices AS devices
        ON devices.id::text = (audit.metadata->>'device_id')
      WHERE audit.action = 'license.activate'
        AND licenses.key_hash IN (repeat('d', 64), repeat('f', 64))
        AND (
          audit.metadata::text LIKE '%' || licenses.key_hash || '%'
          OR audit.metadata::text LIKE '%' || devices.fingerprint_hash || '%'
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.audit_log AS audit
      WHERE audit.action = 'license.activate'
        AND audit.entity_id IN (
          SELECT licenses.id::text
          FROM public.licenses AS licenses
          WHERE licenses.key_hash IN (
            repeat('a', 64), repeat('b', 64), repeat('c', 64),
            repeat('e', 64), repeat('1', 64), repeat('2', 64)
          )
        )
    )
  THEN
    RAISE EXCEPTION 'FAIL: activation audit entries or metadata are incorrect';
  END IF;
  INSERT INTO activate_license_test_results VALUES ('successful-only audit without hashes', 'PASS');

  v_rejected := false;
  BEGIN
    PERFORM public.activate_license_device('bad', repeat('0', 64), NULL, NULL, NULL);
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'FAIL: malformed key hash was accepted'; END IF;
  v_rejected := false;
  BEGIN
    PERFORM public.activate_license_device(repeat('0', 64), 'bad', NULL, NULL, NULL);
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'FAIL: malformed fingerprint hash was accepted'; END IF;
  INSERT INTO activate_license_test_results VALUES ('malformed hashes raise 22023', 'PASS');

  IF has_function_privilege(
      'anon', 'public.activate_license_device(text,text,text,text,text)', 'EXECUTE'
    )
    OR has_function_privilege(
      'authenticated', 'public.activate_license_device(text,text,text,text,text)', 'EXECUTE'
    )
    OR NOT has_function_privilege(
      'service_role', 'public.activate_license_device(text,text,text,text,text)', 'EXECUTE'
    )
  THEN
    RAISE EXCEPTION 'FAIL: function execute grants are incorrect';
  END IF;
  INSERT INTO activate_license_test_results VALUES ('function execute roles', 'PASS');
END;
$$;

SELECT case_name, result
FROM activate_license_test_results
ORDER BY case_name;

SELECT format(
  'Resumen: %s/%s casos PASS',
  count(*) FILTER (WHERE result = 'PASS'),
  count(*)
) AS summary
FROM activate_license_test_results;

ROLLBACK;
