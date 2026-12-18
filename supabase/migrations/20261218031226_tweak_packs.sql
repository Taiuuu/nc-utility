CREATE TABLE public.tweak_packs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL
    CHECK (code ~ '^[a-z0-9]+([._-][a-z0-9]+)*$'),
  version text NOT NULL
    CHECK (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  required_feature text NOT NULL
    REFERENCES public.features(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  manifest jsonb NOT NULL
    CHECK (jsonb_typeof(manifest) = 'object')
    CHECK (octet_length(manifest::text) <= 262144),
  manifest_sha256 text NOT NULL
    CHECK (manifest_sha256 ~ '^[0-9a-f]{64}$'),
  signature text NOT NULL
    CHECK (
      char_length(signature) BETWEEN 80 AND 100
      AND signature ~ '^[A-Za-z0-9+/]+={0,2}$'
    ),
  signing_key_id text NOT NULL
    CHECK (char_length(btrim(signing_key_id)) BETWEEN 1 AND 64),
  min_app_version text
    CHECK (min_app_version IS NULL OR min_app_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  changelog text
    CHECK (changelog IS NULL OR char_length(changelog) <= 4000),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'withdrawn')),
  published_at timestamptz,
  withdrawn_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tweak_packs_code_version_key UNIQUE (code, version),
  CONSTRAINT tweak_packs_publication_consistency_check
    CHECK (status NOT IN ('published', 'withdrawn') OR published_at IS NOT NULL),
  CONSTRAINT tweak_packs_withdrawal_consistency_check
    CHECK (status <> 'withdrawn' OR withdrawn_at IS NOT NULL)
);

CREATE INDEX tweak_packs_status_idx ON public.tweak_packs (status);
CREATE INDEX tweak_packs_required_feature_idx ON public.tweak_packs (required_feature);

CREATE TRIGGER tweak_packs_set_updated_at
  BEFORE UPDATE ON public.tweak_packs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Published packs run on customer PCs and must not change silently. Corrections
-- require publishing a new version and withdrawing the previous one.
CREATE OR REPLACE FUNCTION public.enforce_tweak_pack_immutability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION USING
        ERRCODE = 'check_violation',
        MESSAGE = 'only draft tweak packs may be deleted';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status <> 'draft'
    AND (
      NEW.code IS DISTINCT FROM OLD.code
      OR NEW.version IS DISTINCT FROM OLD.version
      OR NEW.required_feature IS DISTINCT FROM OLD.required_feature
      OR NEW.manifest IS DISTINCT FROM OLD.manifest
      OR NEW.manifest_sha256 IS DISTINCT FROM OLD.manifest_sha256
      OR NEW.signature IS DISTINCT FROM OLD.signature
      OR NEW.signing_key_id IS DISTINCT FROM OLD.signing_key_id
      OR NEW.min_app_version IS DISTINCT FROM OLD.min_app_version
      OR NEW.changelog IS DISTINCT FROM OLD.changelog
      OR NEW.published_at IS DISTINCT FROM OLD.published_at
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = 'check_violation',
      MESSAGE = 'published tweak pack contents are immutable; publish a new version instead';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
    AND NOT (
      (OLD.status = 'draft' AND NEW.status = 'published')
      OR (OLD.status = 'published' AND NEW.status = 'withdrawn')
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = 'check_violation',
      MESSAGE = 'invalid tweak pack status transition';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_tweak_pack_immutability()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER tweak_packs_enforce_immutability
  BEFORE UPDATE OR DELETE ON public.tweak_packs
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_tweak_pack_immutability();

ALTER TABLE public.tweak_packs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tweak_packs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public.tweak_packs TO authenticated;
GRANT INSERT (
  code, version, required_feature, manifest, manifest_sha256, signature,
  signing_key_id, min_app_version, changelog, created_by, status
) ON TABLE public.tweak_packs TO authenticated;
GRANT UPDATE (
  required_feature, manifest, manifest_sha256, signature, signing_key_id,
  min_app_version, changelog, status, published_at, withdrawn_at
) ON TABLE public.tweak_packs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tweak_packs TO service_role;

CREATE POLICY tweak_packs_select_admin
  ON public.tweak_packs FOR SELECT TO authenticated
  USING (public.is_admin());
CREATE POLICY tweak_packs_insert_draft_admin
  ON public.tweak_packs FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND status = 'draft');
CREATE POLICY tweak_packs_update_admin
  ON public.tweak_packs FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
CREATE POLICY tweak_packs_delete_draft_admin
  ON public.tweak_packs FOR DELETE TO authenticated
  USING (public.is_admin() AND status = 'draft');