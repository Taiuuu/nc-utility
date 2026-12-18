BEGIN;

CREATE TEMP TABLE renew_deactivate_test_results (
  case_name text PRIMARY KEY,
  result text NOT NULL
) ON COMMIT DROP;

DO $$
DECLARE
  v_gaming_plan_id uuid;
  v_office_plan_id uuid;
  v_result jsonb;
  v_license_id uuid;
  v_device_id uuid;
  v_missing_device_license_id uuid;
  v_rate_license_id uuid;
  v_old_audit_license_id uuid;
  v_revoked_deactivate_license_id uuid;
  v_features jsonb;
  v_last_seen_at timestamptz;
  v_audit_count bigint;
  v_rejected boolean;
BEGIN
  SELECT plans.id INTO STRICT v_gaming_plan_id
    FROM public.plans AS plans WHERE plans.code = 'gaming';
  SELECT plans.id INTO STRICT v_office_plan_id
    FROM public.plans AS plans WHERE plans.code = 'office';

  v_result := public.renew_license_device(
    '00000000-0000-4000-8000-000000000000', repeat('0', 64), NULL
  );
  IF v_result <> jsonb_build_object('result', 'invalid_license') THEN
    RAISE EXCEPTION 'FAIL: nonexistent renewal license result is incorrect';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('renew nonexistent license', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, status, revoked_at, notes)
  VALUES (repeat('a', 64), 'RVA1', v_gaming_plan_id, 'revoked', now(), '__renew_deactivate_test__')
  RETURNING id INTO v_license_id;
  v_result := public.renew_license_device(v_license_id, repeat('1', 64), NULL);
  IF v_result <> jsonb_build_object('result', 'revoked') THEN
    RAISE EXCEPTION 'FAIL: revoked renewal license result is incorrect';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('renew revoked license', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, status, notes)
  VALUES (repeat('b', 64), 'SUS1', v_gaming_plan_id, 'suspended', '__renew_deactivate_test__')
  RETURNING id INTO v_license_id;
  v_result := public.renew_license_device(v_license_id, repeat('2', 64), NULL);
  IF v_result <> jsonb_build_object('result', 'suspended') THEN
    RAISE EXCEPTION 'FAIL: suspended renewal license result is incorrect';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('renew suspended license', 'PASS');

  INSERT INTO public.licenses (
    key_hash, key_hint, plan_id, status, issued_at, activated_at, expires_at, notes
  )
  VALUES (
    repeat('c', 64), 'EXP1', v_gaming_plan_id, 'active', now() - interval '2 days',
    now() - interval '2 days', now() - interval '1 second', '__renew_deactivate_test__'
  )
  RETURNING id INTO v_license_id;
  v_result := public.renew_license_device(v_license_id, repeat('3', 64), NULL);
  IF v_result <> jsonb_build_object('result', 'expired') THEN
    RAISE EXCEPTION 'FAIL: expired renewal license result is incorrect';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('renew expired license', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, notes)
  VALUES (repeat('d', 64), 'NOD1', v_gaming_plan_id, '__renew_deactivate_test__')
  RETURNING id INTO v_missing_device_license_id;
  v_result := public.renew_license_device(v_missing_device_license_id, repeat('4', 64), NULL);
  IF v_result <> jsonb_build_object('result', 'device_not_found') THEN
    RAISE EXCEPTION 'FAIL: missing device renewal result is incorrect';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('renew missing device', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, notes)
  VALUES (repeat('e', 64), 'REV1', v_gaming_plan_id, '__renew_deactivate_test__')
  RETURNING id INTO v_license_id;
  INSERT INTO public.devices (license_id, fingerprint_hash, status)
  VALUES (v_license_id, repeat('5', 64), 'revoked');
  v_result := public.renew_license_device(v_license_id, repeat('5', 64), NULL);
  IF v_result <> jsonb_build_object('result', 'device_revoked') THEN
    RAISE EXCEPTION 'FAIL: revoked device renewal result is incorrect';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('renew revoked device', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, notes)
  VALUES (repeat('f', 64), 'OKAY', v_gaming_plan_id, '__renew_deactivate_test__')
  RETURNING id INTO v_license_id;
  INSERT INTO public.devices (
    license_id, fingerprint_hash, app_version, last_seen_at
  )
  VALUES (v_license_id, repeat('6', 64), '1.0', now() - interval '1 day')
  RETURNING id INTO v_device_id;
  UPDATE public.licenses SET plan_id = v_office_plan_id WHERE id = v_license_id;
  SELECT count(*) INTO v_audit_count FROM public.audit_log
    WHERE entity_type = 'license' AND entity_id = v_license_id::text;
  v_result := public.renew_license_device(v_license_id, repeat('6', 64), '  2.0  ');
  SELECT devices.last_seen_at INTO v_last_seen_at
    FROM public.devices AS devices WHERE devices.id = v_device_id;
  SELECT COALESCE(
      jsonb_agg(plan_features.feature_code ORDER BY plan_features.feature_code),
      '[]'::jsonb
    )
    INTO v_features
    FROM public.plan_features AS plan_features
    WHERE plan_features.plan_id = v_office_plan_id;
  IF v_result->>'result' <> 'ok'
    OR v_result#>>'{license,plan_code}' <> 'office'
    OR v_result#>'{license,features}' IS DISTINCT FROM v_features
    OR v_last_seen_at <= now() - interval '1 day'
    OR (SELECT devices.app_version FROM public.devices AS devices WHERE devices.id = v_device_id) <> '2.0'
    OR (SELECT count(*) FROM public.audit_log
        WHERE entity_type = 'license' AND entity_id = v_license_id::text) <> v_audit_count
  THEN
    RAISE EXCEPTION 'FAIL: successful renewal did not refresh current license data without audit';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('renew refreshes current plan without audit', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, max_devices, notes)
  VALUES (repeat('1', 64), 'DEA1', v_gaming_plan_id, 1, '__renew_deactivate_test__')
  RETURNING id INTO v_license_id;
  INSERT INTO public.devices (license_id, fingerprint_hash)
  VALUES (v_license_id, repeat('7', 64))
  RETURNING id INTO v_device_id;
  v_result := public.deactivate_license_device(v_license_id, repeat('7', 64));
  IF v_result <> jsonb_build_object('result', 'ok', 'deactivated', true)
    OR EXISTS (SELECT 1 FROM public.devices WHERE id = v_device_id)
    OR (SELECT count(*) FROM public.audit_log
        WHERE action = 'license.deactivate'
          AND entity_type = 'license'
          AND entity_id = v_license_id::text) <> 1
    OR NOT EXISTS (
      SELECT 1 FROM public.audit_log AS audit
      WHERE audit.action = 'license.deactivate'
        AND audit.entity_type = 'license'
        AND audit.entity_id = v_license_id::text
        AND audit.metadata = jsonb_build_object('device_id', v_device_id::text)
    )
  THEN
    RAISE EXCEPTION 'FAIL: deactivation did not delete device and audit only its id';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('deactivate deletes and audits safe metadata', 'PASS');

  v_audit_count := (
    SELECT count(*) FROM public.audit_log
    WHERE action = 'license.deactivate' AND entity_id = v_license_id::text
  );
  v_result := public.deactivate_license_device(v_license_id, repeat('7', 64));
  IF v_result <> jsonb_build_object('result', 'ok', 'deactivated', false)
    OR (SELECT count(*) FROM public.audit_log
        WHERE action = 'license.deactivate' AND entity_id = v_license_id::text) <> v_audit_count
  THEN
    RAISE EXCEPTION 'FAIL: repeated deactivation was not idempotent';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('deactivate missing device idempotently', 'PASS');

  v_result := public.activate_license_device(
    repeat('1', 64), repeat('8', 64), NULL, NULL, NULL
  );
  IF v_result->>'result' <> 'ok'
    OR (SELECT count(*) FROM public.devices WHERE license_id = v_license_id AND status = 'active') <> 1
  THEN
    RAISE EXCEPTION 'FAIL: deactivated device did not release its capacity';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('deactivation releases capacity for activation', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, max_devices, notes)
  VALUES (repeat('2', 64), 'LIM1', v_gaming_plan_id, 1, '__renew_deactivate_test__')
  RETURNING id INTO v_rate_license_id;
  INSERT INTO public.devices (license_id, fingerprint_hash)
  VALUES (v_rate_license_id, repeat('9', 64));
  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, metadata, created_at)
  VALUES
    (NULL, 'license.deactivate', 'license', v_rate_license_id::text, '{}', now() - interval '1 day'),
    (NULL, 'license.deactivate', 'license', v_rate_license_id::text, '{}', now() - interval '2 days'),
    (NULL, 'license.deactivate', 'license', v_rate_license_id::text, '{}', now() - interval '3 days');
  v_result := public.deactivate_license_device(v_rate_license_id, repeat('9', 64));
  IF v_result <> jsonb_build_object('result', 'too_many_deactivations')
    OR (SELECT count(*) FROM public.devices
        WHERE license_id = v_rate_license_id AND fingerprint_hash = repeat('9', 64)) <> 1
    OR (SELECT count(*) FROM public.audit_log
        WHERE action = 'license.deactivate'
          AND entity_type = 'license'
          AND entity_id = v_rate_license_id::text) <> 3
  THEN
    RAISE EXCEPTION 'FAIL: fourth deactivation was not rate limited without deleting device';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('fourth deactivation in 30 days is blocked', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, notes)
  VALUES (repeat('3', 64), 'OLD1', v_gaming_plan_id, '__renew_deactivate_test__')
  RETURNING id INTO v_old_audit_license_id;
  INSERT INTO public.devices (license_id, fingerprint_hash)
  VALUES (v_old_audit_license_id, repeat('a', 64));
  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, metadata, created_at)
  VALUES
    (NULL, 'license.deactivate', 'license', v_old_audit_license_id::text, '{}', now() - interval '31 days'),
    (NULL, 'license.deactivate', 'license', v_old_audit_license_id::text, '{}', now() - interval '32 days'),
    (NULL, 'license.deactivate', 'license', v_old_audit_license_id::text, '{}', now() - interval '33 days');
  v_result := public.deactivate_license_device(v_old_audit_license_id, repeat('a', 64));
  IF v_result <> jsonb_build_object('result', 'ok', 'deactivated', true)
    OR EXISTS (SELECT 1 FROM public.devices WHERE license_id = v_old_audit_license_id)
  THEN
    RAISE EXCEPTION 'FAIL: deactivations older than 30 days were counted';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('deactivation window excludes older audit rows', 'PASS');

  INSERT INTO public.licenses (key_hash, key_hint, plan_id, status, revoked_at, notes)
  VALUES (repeat('4', 64), 'REV2', v_gaming_plan_id, 'revoked', now(), '__renew_deactivate_test__')
  RETURNING id INTO v_revoked_deactivate_license_id;
  INSERT INTO public.devices (license_id, fingerprint_hash)
  VALUES (v_revoked_deactivate_license_id, repeat('b', 64));
  v_result := public.deactivate_license_device(v_revoked_deactivate_license_id, repeat('b', 64));
  IF v_result <> jsonb_build_object('result', 'ok', 'deactivated', true)
    OR EXISTS (SELECT 1 FROM public.devices WHERE license_id = v_revoked_deactivate_license_id)
  THEN
    RAISE EXCEPTION 'FAIL: revoked license could not be deactivated';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('deactivate works for revoked license', 'PASS');

  v_result := public.deactivate_license_device(
    '00000000-0000-4000-8000-000000000000', repeat('c', 64)
  );
  IF v_result <> jsonb_build_object('result', 'invalid_license') THEN
    RAISE EXCEPTION 'FAIL: nonexistent deactivation license result is incorrect';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('deactivate nonexistent license', 'PASS');

  v_rejected := false;
  BEGIN
    PERFORM public.renew_license_device(v_license_id, 'bad', NULL);
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'FAIL: renew accepted malformed fingerprint'; END IF;
  v_rejected := false;
  BEGIN
    PERFORM public.deactivate_license_device(v_license_id, 'bad');
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'FAIL: deactivate accepted malformed fingerprint'; END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('malformed fingerprints raise 22023', 'PASS');

  IF has_function_privilege(
      'anon', 'public.renew_license_device(uuid,text,text)', 'EXECUTE'
    )
    OR has_function_privilege(
      'authenticated', 'public.renew_license_device(uuid,text,text)', 'EXECUTE'
    )
    OR NOT has_function_privilege(
      'service_role', 'public.renew_license_device(uuid,text,text)', 'EXECUTE'
    )
    OR has_function_privilege(
      'anon', 'public.deactivate_license_device(uuid,text)', 'EXECUTE'
    )
    OR has_function_privilege(
      'authenticated', 'public.deactivate_license_device(uuid,text)', 'EXECUTE'
    )
    OR NOT has_function_privilege(
      'service_role', 'public.deactivate_license_device(uuid,text)', 'EXECUTE'
    )
  THEN
    RAISE EXCEPTION 'FAIL: function execute grants are incorrect';
  END IF;
  INSERT INTO renew_deactivate_test_results VALUES ('RPC execute roles', 'PASS');
END;
$$;

SELECT case_name, result
FROM (
  SELECT case_name, result, 0 AS sort_order
    FROM renew_deactivate_test_results
  UNION ALL
  SELECT
    'Resumen',
    format(
      'Resumen: %s/%s casos PASS',
      count(*) FILTER (WHERE result = 'PASS'),
      count(*)
    ),
    1
    FROM renew_deactivate_test_results
) AS test_output
ORDER BY sort_order, case_name;

ROLLBACK;
