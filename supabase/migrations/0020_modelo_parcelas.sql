-- =====================================================================
-- Migration 0020: modelo de parcelas por buffet
-- ---------------------------------------------------------------------
-- payment_template: parcelas padrão do buffet, usadas no botão
-- "Usar modelo do buffet" do cronograma de pagamento do evento:
--   [{"description": "Entrada", "percent": 20, "due": "ato"},
--    {"description": "10 dias antes", "percent": 40, "due": "antes", "days": 10},
--    {"description": "No dia do evento", "percent": 40, "due": "dia"}]
-- due: ato = na contratação | antes = X dias antes do evento | dia = no dia
-- Aplicar no Supabase SQL Editor. Idempotente.
-- =====================================================================

ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS payment_template JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenants_payment_template_check') THEN
    ALTER TABLE public.tenants ADD CONSTRAINT tenants_payment_template_check
      CHECK (jsonb_typeof(payment_template) = 'array' AND pg_column_size(payment_template) <= 20000);
  END IF;
END $$;

COMMENT ON COLUMN public.tenants.payment_template IS 'Modelo de parcelas do buffet: [{description, percent, due: ato|antes|dia, days}]';

NOTIFY pgrst, 'reload schema';
