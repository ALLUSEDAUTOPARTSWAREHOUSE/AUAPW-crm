-- Additive only: one reference number per lead. The same number becomes the order, quote and invoice number.
CREATE TABLE IF NOT EXISTS public.lead_numbers (
  lead_id text PRIMARY KEY,
  number text NOT NULL UNIQUE,
  order_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
