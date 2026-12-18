CREATE TABLE public.service_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  license_id uuid REFERENCES public.licenses(id) ON DELETE SET NULL,
  plan_id uuid REFERENCES public.plans(id) ON DELETE SET NULL,
  service_type text NOT NULL DEFAULT 'remote_optimization'
    CHECK (service_type IN ('remote_optimization', 'tweak_session', 'consultation', 'support', 'other')),
  performed_at timestamptz NOT NULL DEFAULT now(),
  summary text NOT NULL
    CHECK (char_length(btrim(summary)) BETWEEN 1 AND 4000),
  tweaks_applied jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(tweaks_applied) = 'array')
    CHECK (octet_length(tweaks_applied::text) <= 65536),
  metrics_before jsonb
    CHECK (
      metrics_before IS NULL
      OR (jsonb_typeof(metrics_before) = 'object'
        AND octet_length(metrics_before::text) <= 65536)
    ),
  metrics_after jsonb
    CHECK (
      metrics_after IS NULL
      OR (jsonb_typeof(metrics_after) = 'object'
        AND octet_length(metrics_after::text) <= 65536)
    ),
  outcome text NOT NULL DEFAULT 'success'
    CHECK (outcome IN ('success', 'partial', 'failed', 'pending_followup')),
  price_amount numeric(12,2)
    CHECK (price_amount IS NULL OR price_amount >= 0),
  price_currency text NOT NULL DEFAULT 'ARS'
    CHECK (price_currency ~ '^[A-Z]{3}$'),
  notes text
    CHECK (notes IS NULL OR char_length(notes) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX service_records_customer_id_idx ON public.service_records (customer_id);
CREATE INDEX service_records_performed_at_idx ON public.service_records (performed_at DESC);
CREATE INDEX service_records_booking_id_idx ON public.service_records (booking_id);

CREATE TRIGGER service_records_set_updated_at
  BEFORE UPDATE ON public.service_records
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.service_records ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.service_records FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.service_records TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.service_records TO service_role;

CREATE POLICY service_records_select_admin
  ON public.service_records FOR SELECT TO authenticated
  USING (public.is_admin());
CREATE POLICY service_records_insert_admin
  ON public.service_records FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());
CREATE POLICY service_records_update_admin
  ON public.service_records FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
CREATE POLICY service_records_delete_admin
  ON public.service_records FOR DELETE TO authenticated
  USING (public.is_admin());