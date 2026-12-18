CREATE TABLE public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  contact_name text NOT NULL
    CHECK (char_length(btrim(contact_name)) BETWEEN 1 AND 120),
  contact_channel text NOT NULL DEFAULT 'other'
    CHECK (contact_channel IN ('instagram', 'tiktok', 'whatsapp', 'discord', 'email', 'other')),
  contact_value text NOT NULL
    CHECK (char_length(btrim(contact_value)) BETWEEN 1 AND 200),
  plan_id uuid REFERENCES public.plans(id) ON DELETE RESTRICT,
  scheduled_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'confirmed', 'completed', 'cancelled', 'no_show')),
  source text NOT NULL DEFAULT 'landing'
    CHECK (source IN ('landing', 'manual')),
  message text
    CHECK (message IS NULL OR char_length(message) <= 2000),
  admin_notes text
    CHECK (admin_notes IS NULL OR char_length(admin_notes) <= 4000),
  cancelled_reason text
    CHECK (cancelled_reason IS NULL OR char_length(cancelled_reason) <= 500),
  pc_specs_id uuid REFERENCES public.pc_specs(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bookings_duration_check
    CHECK (
      ends_at > scheduled_at
      AND ends_at - scheduled_at BETWEEN interval '15 minutes' AND interval '8 hours'
    ),
  CONSTRAINT bookings_no_active_overlap
    EXCLUDE USING gist (tstzrange(scheduled_at, ends_at) WITH &&)
    WHERE (status IN ('requested', 'confirmed'))
);

CREATE INDEX bookings_scheduled_at_idx ON public.bookings (scheduled_at);
CREATE INDEX bookings_status_idx ON public.bookings (status);
CREATE INDEX bookings_customer_id_idx ON public.bookings (customer_id);
CREATE INDEX bookings_plan_id_idx ON public.bookings (plan_id);

CREATE TRIGGER bookings_set_updated_at
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Requested bookings reserve the slot as well as confirmed ones. Public-form
-- anti-spam controls (Turnstile and rate limiting) belong in the E15 Edge Function.
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.bookings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public.bookings TO authenticated;
GRANT INSERT (
  customer_id, contact_name, contact_channel, contact_value, plan_id,
  scheduled_at, ends_at, status, source, message, admin_notes,
  cancelled_reason, pc_specs_id
) ON TABLE public.bookings TO authenticated;
GRANT UPDATE (
  customer_id, contact_name, contact_channel, contact_value, plan_id,
  scheduled_at, ends_at, status, message, admin_notes, cancelled_reason, pc_specs_id
) ON TABLE public.bookings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bookings TO service_role;

CREATE POLICY bookings_select_admin
  ON public.bookings FOR SELECT TO authenticated
  USING (public.is_admin());
CREATE POLICY bookings_insert_admin
  ON public.bookings FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());
CREATE POLICY bookings_update_admin
  ON public.bookings FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
CREATE POLICY bookings_delete_admin
  ON public.bookings FOR DELETE TO authenticated
  USING (public.is_admin());