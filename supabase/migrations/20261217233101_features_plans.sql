CREATE TABLE IF NOT EXISTS public.features (
  code text PRIMARY KEY CHECK (code ~ '^[a-z0-9]+([._-][a-z0-9]+)*$'),
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]+([._-][a-z0-9]+)*$'),
  name text NOT NULL,
  description text,
  duration_days integer CHECK (duration_days IS NULL OR duration_days > 0),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.plan_features (
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  feature_code text NOT NULL REFERENCES public.features(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  PRIMARY KEY (plan_id, feature_code)
);

CREATE INDEX IF NOT EXISTS plan_features_feature_code_idx
  ON public.plan_features (feature_code);

DROP TRIGGER IF EXISTS plans_set_updated_at ON public.plans;
CREATE TRIGGER plans_set_updated_at
  BEFORE UPDATE ON public.plans
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.features ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_features ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.features, public.plans, public.plan_features FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.features TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.plans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.plan_features TO authenticated;

DROP POLICY IF EXISTS features_select_admin ON public.features;
CREATE POLICY features_select_admin
  ON public.features FOR SELECT TO authenticated
  USING (public.is_admin());
DROP POLICY IF EXISTS features_insert_admin ON public.features;
CREATE POLICY features_insert_admin
  ON public.features FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS features_update_admin ON public.features;
CREATE POLICY features_update_admin
  ON public.features FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS features_delete_admin ON public.features;
CREATE POLICY features_delete_admin
  ON public.features FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS plans_select_admin ON public.plans;
CREATE POLICY plans_select_admin
  ON public.plans FOR SELECT TO authenticated
  USING (public.is_admin());
DROP POLICY IF EXISTS plans_insert_admin ON public.plans;
CREATE POLICY plans_insert_admin
  ON public.plans FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS plans_update_admin ON public.plans;
CREATE POLICY plans_update_admin
  ON public.plans FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS plans_delete_admin ON public.plans;
CREATE POLICY plans_delete_admin
  ON public.plans FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS plan_features_select_admin ON public.plan_features;
CREATE POLICY plan_features_select_admin
  ON public.plan_features FOR SELECT TO authenticated
  USING (public.is_admin());
DROP POLICY IF EXISTS plan_features_insert_admin ON public.plan_features;
CREATE POLICY plan_features_insert_admin
  ON public.plan_features FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS plan_features_update_admin ON public.plan_features;
CREATE POLICY plan_features_update_admin
  ON public.plan_features FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS plan_features_delete_admin ON public.plan_features;
CREATE POLICY plan_features_delete_admin
  ON public.plan_features FOR DELETE TO authenticated
  USING (public.is_admin());