-- Customer records contain only the contact details needed for license administration.
CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL
    CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 120),
  contact_channel text NOT NULL DEFAULT 'other'
    CHECK (contact_channel IN ('instagram', 'tiktok', 'whatsapp', 'discord', 'email', 'other')),
  contact_value text
    CHECK (contact_value IS NULL OR char_length(contact_value) <= 200),
  notes text
    CHECK (notes IS NULL OR char_length(notes) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX customers_display_name_lower_idx ON public.customers (lower(display_name));

CREATE TRIGGER customers_set_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.customers FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customers TO service_role;

CREATE POLICY customers_select_admin
  ON public.customers FOR SELECT TO authenticated
  USING (public.is_admin());
CREATE POLICY customers_insert_admin
  ON public.customers FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());
CREATE POLICY customers_update_admin
  ON public.customers FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
CREATE POLICY customers_delete_admin
  ON public.customers FOR DELETE TO authenticated
  USING (public.is_admin());