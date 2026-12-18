-- PC specifications are immutable snapshots; every change creates a new row.
CREATE TABLE public.pc_specs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  device_id uuid REFERENCES public.devices(id) ON DELETE SET NULL,
  source text NOT NULL
    CHECK (source IN ('app', 'booking', 'manual')),
  schema_version smallint NOT NULL DEFAULT 1,
  specs jsonb NOT NULL
    CHECK (jsonb_typeof(specs) = 'object')
    CHECK (octet_length(specs::text) <= 65536),
  cpu_model text
    CHECK (cpu_model IS NULL OR char_length(cpu_model) <= 200),
  gpu_model text
    CHECK (gpu_model IS NULL OR char_length(gpu_model) <= 200),
  ram_gb numeric(6,1)
    CHECK (ram_gb IS NULL OR ram_gb >= 0),
  os_version text
    CHECK (os_version IS NULL OR char_length(os_version) <= 200),
  consent_at timestamptz,
  captured_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pc_specs_app_consent_check
    CHECK (source <> 'app' OR consent_at IS NOT NULL)
);

CREATE INDEX pc_specs_customer_id_idx ON public.pc_specs (customer_id);
CREATE INDEX pc_specs_device_id_idx ON public.pc_specs (device_id);
CREATE INDEX pc_specs_captured_at_idx ON public.pc_specs (captured_at DESC);

ALTER TABLE public.pc_specs ENABLE ROW LEVEL SECURITY;

-- Only manually entered specs are writable from the admin API. App/booking
-- snapshots are inserted by trusted Edge Functions after consent is recorded.
REVOKE ALL ON TABLE public.pc_specs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public.pc_specs TO authenticated;
GRANT INSERT (customer_id, source, schema_version, specs, cpu_model, gpu_model, ram_gb, os_version)
  ON TABLE public.pc_specs TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.pc_specs TO service_role;

CREATE POLICY pc_specs_select_admin
  ON public.pc_specs FOR SELECT TO authenticated
  USING (public.is_admin());
CREATE POLICY pc_specs_insert_manual_admin
  ON public.pc_specs FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND source = 'manual');
CREATE POLICY pc_specs_delete_admin
  ON public.pc_specs FOR DELETE TO authenticated
  USING (public.is_admin());