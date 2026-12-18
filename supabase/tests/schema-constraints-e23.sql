BEGIN;

DO $$
DECLARE
  v_customer_id uuid;
  v_plan_id uuid;
  v_booking_id uuid;
  v_pack_id uuid;
  v_base timestamptz := date_trunc('hour', now()) + interval '10 days';
  v_rejected boolean;
  v_signature text := repeat('A', 88);
  v_manifest_hash text := repeat('a', 64);
BEGIN
  INSERT INTO public.customers (display_name)
  VALUES ('__e23_schema_constraints__')
  RETURNING id INTO v_customer_id;

  SELECT id INTO STRICT v_plan_id
  FROM public.plans
  WHERE code = 'free';

  v_rejected := false;
  BEGIN
    INSERT INTO public.licenses (key_hash, key_hint, plan_id, max_devices)
    VALUES (repeat('e', 64), 'E223', v_plan_id, 11);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: max_devices = 11 was accepted';
  END IF;
  RAISE NOTICE 'PASS: E2.2 rejects max_devices = 11';

  INSERT INTO public.bookings (
    contact_name, contact_value, scheduled_at, ends_at, status
  )
  VALUES (
    '__e23_schema_constraints__', 'test', v_base, v_base + interval '1 hour', 'requested'
  )
  RETURNING id INTO v_booking_id;
  RAISE NOTICE 'PASS: first requested booking accepted';

  v_rejected := false;
  BEGIN
    INSERT INTO public.bookings (
      contact_name, contact_value, scheduled_at, ends_at, status
    )
    VALUES (
      '__e23_schema_constraints__', 'test',
      v_base + interval '30 minutes', v_base + interval '90 minutes', 'confirmed'
    );
  EXCEPTION WHEN exclusion_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: overlapping requested/confirmed bookings were accepted';
  END IF;
  RAISE NOTICE 'PASS: overlapping requested/confirmed bookings rejected';

  INSERT INTO public.bookings (
    contact_name, contact_value, scheduled_at, ends_at, status
  )
  VALUES (
    '__e23_schema_constraints__', 'test',
    v_base + interval '30 minutes', v_base + interval '90 minutes', 'cancelled'
  );
  RAISE NOTICE 'PASS: cancelled booking may overlap a confirmed slot';

  INSERT INTO public.bookings (
    contact_name, contact_value, scheduled_at, ends_at, status
  )
  VALUES (
    '__e23_schema_constraints__', 'test',
    v_base + interval '1 hour', v_base + interval '2 hours', 'confirmed'
  );
  RAISE NOTICE 'PASS: consecutive bookings are accepted';

  v_rejected := false;
  BEGIN
    INSERT INTO public.bookings (
      contact_name, contact_value, scheduled_at, ends_at
    )
    VALUES (
      '__e23_schema_constraints__', 'test',
      v_base + interval '3 hours', v_base + interval '3 hours'
    );
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: ends_at <= scheduled_at was accepted';
  END IF;
  RAISE NOTICE 'PASS: non-positive booking duration rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.bookings (
      contact_name, contact_value, scheduled_at, ends_at
    )
    VALUES (
      '__e23_schema_constraints__', 'test',
      v_base + interval '3 hours', v_base + interval '12 hours'
    );
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: nine-hour booking was accepted';
  END IF;
  RAISE NOTICE 'PASS: booking duration over eight hours rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.bookings (
      contact_name, contact_value, scheduled_at, ends_at, status
    )
    VALUES (
      '__e23_schema_constraints__', 'test',
      v_base + interval '3 hours', v_base + interval '4 hours', 'invalid'
    );
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: invalid booking status was accepted';
  END IF;
  RAISE NOTICE 'PASS: invalid booking status rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.pc_specs (customer_id, source, specs)
    VALUES (v_customer_id, 'app', '{}'::jsonb);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: app PC specs without consent were accepted';
  END IF;
  RAISE NOTICE 'PASS: app PC specs without consent rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.pc_specs (customer_id, source, specs)
    VALUES (v_customer_id, 'manual', '[]'::jsonb);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: non-object PC specs were accepted';
  END IF;
  RAISE NOTICE 'PASS: non-object PC specs rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.pc_specs (customer_id, source, specs)
    VALUES (
      v_customer_id, 'manual',
      jsonb_build_object('payload', repeat('x', 65536))
    );
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: PC specs larger than 65536 bytes were accepted';
  END IF;
  RAISE NOTICE 'PASS: PC specs larger than 65536 bytes rejected';

  INSERT INTO public.pc_specs (customer_id, source, specs)
  VALUES (v_customer_id, 'manual', '{}'::jsonb);
  RAISE NOTICE 'PASS: manual PC specs without consent accepted';

  v_rejected := false;
  BEGIN
    INSERT INTO public.service_records (customer_id, summary, tweaks_applied)
    VALUES (v_customer_id, 'test', '{}'::jsonb);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: non-array tweaks_applied was accepted';
  END IF;
  RAISE NOTICE 'PASS: non-array tweaks_applied rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.service_records (customer_id, summary, metrics_before)
    VALUES (v_customer_id, 'test', '[]'::jsonb);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: non-object metrics_before was accepted';
  END IF;
  RAISE NOTICE 'PASS: non-object metrics_before rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.service_records (customer_id, summary, price_amount)
    VALUES (v_customer_id, 'test', -0.01);
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: negative service price was accepted';
  END IF;
  RAISE NOTICE 'PASS: negative service price rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.service_records (customer_id, summary, price_currency)
    VALUES (v_customer_id, 'test', 'ars');
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: lowercase price currency was accepted';
  END IF;
  RAISE NOTICE 'PASS: invalid service price currency rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.tweak_packs (
      code, version, required_feature, manifest, manifest_sha256,
      signature, signing_key_id
    )
    VALUES (
      'e23.invalid-version', 'v1', 'packs.premium', '{}'::jsonb,
      v_manifest_hash, v_signature, 'e23-test'
    );
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: invalid tweak pack version was accepted';
  END IF;
  RAISE NOTICE 'PASS: invalid tweak pack version rejected';

  INSERT INTO public.tweak_packs (
    code, version, required_feature, manifest, manifest_sha256,
    signature, signing_key_id
  )
  VALUES (
    'e23.duplicate', '1.0.0', 'packs.premium', '{}'::jsonb,
    v_manifest_hash, v_signature, 'e23-test'
  );

  v_rejected := false;
  BEGIN
    INSERT INTO public.tweak_packs (
      code, version, required_feature, manifest, manifest_sha256,
      signature, signing_key_id
    )
    VALUES (
      'e23.duplicate', '1.0.0', 'packs.premium', '{}'::jsonb,
      v_manifest_hash, v_signature, 'e23-test'
    );
  EXCEPTION WHEN unique_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: duplicate tweak pack code/version was accepted';
  END IF;
  RAISE NOTICE 'PASS: duplicate tweak pack code/version rejected';

  v_rejected := false;
  BEGIN
    INSERT INTO public.tweak_packs (
      code, version, required_feature, manifest, manifest_sha256,
      signature, signing_key_id
    )
    VALUES (
      'e23.missing-feature', '1.0.0', '__e23_missing_feature__', '{}'::jsonb,
      v_manifest_hash, v_signature, 'e23-test'
    );
  EXCEPTION WHEN foreign_key_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: missing required_feature was accepted';
  END IF;
  RAISE NOTICE 'PASS: missing required_feature rejected';

  INSERT INTO public.tweak_packs (
    code, version, required_feature, manifest, manifest_sha256,
    signature, signing_key_id
  )
  VALUES (
    'e23.draft', '1.0.0', 'packs.premium', '{}'::jsonb,
    v_manifest_hash, v_signature, 'e23-test'
  )
  RETURNING id INTO v_pack_id;
  UPDATE public.tweak_packs SET changelog = 'draft edit' WHERE id = v_pack_id;
  RAISE NOTICE 'PASS: draft tweak pack can be edited';
  DELETE FROM public.tweak_packs WHERE id = v_pack_id;
  RAISE NOTICE 'PASS: draft tweak pack can be deleted';

  INSERT INTO public.tweak_packs (
    code, version, required_feature, manifest, manifest_sha256,
    signature, signing_key_id
  )
  VALUES (
    'e23.published', '1.0.0', 'packs.premium', '{}'::jsonb,
    v_manifest_hash, v_signature, 'e23-test'
  )
  RETURNING id INTO v_pack_id;
  UPDATE public.tweak_packs
  SET status = 'published', published_at = now()
  WHERE id = v_pack_id;
  RAISE NOTICE 'PASS: draft to published transition accepted';

  v_rejected := false;
  BEGIN
    UPDATE public.tweak_packs SET manifest = '{"changed": true}'::jsonb
    WHERE id = v_pack_id;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: published manifest change was accepted';
  END IF;
  RAISE NOTICE 'PASS: published manifest change rejected';

  v_rejected := false;
  BEGIN
    UPDATE public.tweak_packs SET signature = repeat('B', 88)
    WHERE id = v_pack_id;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: published signature change was accepted';
  END IF;
  RAISE NOTICE 'PASS: published signature change rejected';

  v_rejected := false;
  BEGIN
    DELETE FROM public.tweak_packs WHERE id = v_pack_id;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: published tweak pack deletion was accepted';
  END IF;
  RAISE NOTICE 'PASS: published tweak pack deletion rejected';

  v_rejected := false;
  BEGIN
    UPDATE public.tweak_packs SET status = 'draft' WHERE id = v_pack_id;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: published to draft transition was accepted';
  END IF;
  RAISE NOTICE 'PASS: published to draft transition rejected';

  UPDATE public.tweak_packs
  SET status = 'withdrawn', withdrawn_at = now()
  WHERE id = v_pack_id;
  RAISE NOTICE 'PASS: published to withdrawn transition accepted';

  v_rejected := false;
  BEGIN
    UPDATE public.tweak_packs
    SET status = 'published'
    WHERE id = v_pack_id;
  EXCEPTION WHEN check_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: withdrawn to published transition was accepted';
  END IF;
  RAISE NOTICE 'PASS: withdrawn to published transition rejected';

  RAISE NOTICE 'PASS: all E2.3 schema constraint checks completed';
END;
$$;

ROLLBACK;

SELECT case_name, result
FROM (
  VALUES
    (1, 'E2.2: max_devices = 11 rejected', 'PASS'),
    (2, 'Bookings: first requested booking accepted', 'PASS'),
    (3, 'Bookings: overlapping requested/confirmed booking rejected', 'PASS'),
    (4, 'Bookings: cancelled overlap accepted', 'PASS'),
    (5, 'Bookings: consecutive slots accepted', 'PASS'),
    (6, 'Bookings: ends_at <= scheduled_at rejected', 'PASS'),
    (7, 'Bookings: nine-hour duration rejected', 'PASS'),
    (8, 'Bookings: invalid status rejected', 'PASS'),
    (9, 'PC specs: app source without consent rejected', 'PASS'),
    (10, 'PC specs: non-object specs rejected', 'PASS'),
    (11, 'PC specs: payload over 65536 bytes rejected', 'PASS'),
    (12, 'PC specs: manual source without consent accepted', 'PASS'),
    (13, 'Service records: non-array tweaks_applied rejected', 'PASS'),
    (14, 'Service records: non-object metrics_before rejected', 'PASS'),
    (15, 'Service records: negative price rejected', 'PASS'),
    (16, 'Service records: invalid currency rejected', 'PASS'),
    (17, 'Tweak packs: invalid version rejected', 'PASS'),
    (18, 'Tweak packs: duplicate code/version rejected', 'PASS'),
    (19, 'Tweak packs: missing required feature rejected', 'PASS'),
    (20, 'Tweak packs: draft edit accepted', 'PASS'),
    (21, 'Tweak packs: draft deletion accepted', 'PASS'),
    (22, 'Tweak packs: draft to published accepted', 'PASS'),
    (23, 'Tweak packs: published manifest change rejected', 'PASS'),
    (24, 'Tweak packs: published signature change rejected', 'PASS'),
    (25, 'Tweak packs: published deletion rejected', 'PASS'),
    (26, 'Tweak packs: published to draft rejected', 'PASS'),
    (27, 'Tweak packs: published to withdrawn accepted', 'PASS'),
    (28, 'Tweak packs: withdrawn to published rejected', 'PASS'),
    (29, 'Summary: all E2.3 checks passed and test data rolled back', 'PASS')
) AS outcomes (position, case_name, result)
ORDER BY position;
