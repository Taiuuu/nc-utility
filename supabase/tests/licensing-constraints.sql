BEGIN;

DO $$
DECLARE
  v_customer_id uuid;
  v_plan_id uuid;
  v_license_id uuid;
  v_revoked_device_id uuid;
  v_rejected boolean;
BEGIN
  INSERT INTO public.customers (display_name)
  VALUES ('__licensing_constraints_test__')
  RETURNING id INTO v_customer_id;

  SELECT id INTO STRICT v_plan_id
  FROM public.plans
  WHERE code = 'free';

  v_rejected := false;
  BEGIN
    INSERT INTO public.licenses (key_hash, key_hint, plan_id)
    VALUES ('invalid-hash', 'TEST', v_plan_id);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: malformed key_hash was accepted';
  END IF;
  RAISE NOTICE 'PASS: malformed key_hash rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.licenses (key_hash, key_hint, plan_id, status)
    VALUES (repeat('1', 64), 'TEST', v_plan_id, 'revoked');
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: revoked license without revoked_at was accepted';
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.licenses (key_hash, key_hint, plan_id, revoked_at)
    VALUES (repeat('2', 64), 'TEST', v_plan_id, now());
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: non-revoked license with revoked_at was accepted';
  END IF;
  RAISE NOTICE 'PASS: both revoked_at consistency directions rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.licenses (key_hash, key_hint, plan_id, max_devices)
    VALUES (repeat('3', 64), 'TEST', v_plan_id, 0);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: max_devices outside 1..10 was accepted';
  END IF;
  RAISE NOTICE 'PASS: max_devices outside 1..10 rejected';

  INSERT INTO public.licenses (key_hash, key_hint, customer_id, plan_id, max_devices)
  VALUES (repeat('a', 64), 'TEST', v_customer_id, v_plan_id, 1)
  RETURNING id INTO v_license_id;

  INSERT INTO public.devices (license_id, fingerprint_hash)
  VALUES (v_license_id, repeat('a', 64));
  RAISE NOTICE 'PASS: first active device accepted';

  v_rejected := false;
  BEGIN
    INSERT INTO public.devices (license_id, fingerprint_hash)
    VALUES (v_license_id, repeat('b', 64));
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: second active device exceeded max_devices';
  END IF;

  INSERT INTO public.devices (license_id, fingerprint_hash, status)
  VALUES (v_license_id, repeat('c', 64), 'revoked')
  RETURNING id INTO v_revoked_device_id;
  RAISE NOTICE 'PASS: second active device rejected and revoked device accepted';

  v_rejected := false;
  BEGIN
    UPDATE public.devices
    SET status = 'active'
    WHERE id = v_revoked_device_id;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: revoked device reactivated beyond max_devices';
  END IF;
  RAISE NOTICE 'PASS: reactivation beyond max_devices rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.devices (license_id, fingerprint_hash, status)
    VALUES (v_license_id, repeat('a', 64), 'revoked');
  EXCEPTION WHEN unique_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: duplicate license/fingerprint was accepted';
  END IF;
  RAISE NOTICE 'PASS: duplicate license/fingerprint rejected';

  IF public.license_is_valid('active', NULL) IS DISTINCT FROM true
    OR public.license_is_valid('active', now() - interval '1 second') IS DISTINCT FROM false
    OR public.license_is_valid('suspended', NULL) IS DISTINCT FROM false
    OR public.license_is_valid('revoked', NULL) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'FAIL: license_is_valid returned an unexpected result';
  END IF;
  RAISE NOTICE 'PASS: license_is_valid active/unexpired, expired, suspended and revoked cases';
  RAISE NOTICE 'PASS: all licensing constraint checks completed';
END;
$$;

ROLLBACK;

SELECT 'PASS: all licensing constraint checks completed; test rows rolled back' AS summary;
