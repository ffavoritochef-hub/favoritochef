-- =====================================================================
-- Migration 0019: dados extras da proposta de cardápio do evento
-- ---------------------------------------------------------------------
-- menu_notes       : frases/observações da proposta, uma por linha
-- extra_hour_value : valor cobrado por hora adicional (R$)
-- Equipe vem de event_employees e o pagamento de event_installments.
-- Aplicar no Supabase SQL Editor. Idempotente.
-- =====================================================================

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS menu_notes TEXT NULL;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS extra_hour_value NUMERIC(12,2) NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_extra_hour_value_check') THEN
    ALTER TABLE public.events ADD CONSTRAINT events_extra_hour_value_check CHECK (extra_hour_value IS NULL OR extra_hour_value >= 0);
  END IF;
END $$;

COMMENT ON COLUMN public.events.menu_notes IS 'Frases/observações da proposta de cardápio, uma por linha';
COMMENT ON COLUMN public.events.extra_hour_value IS 'Valor da hora adicional (R$) mostrado na proposta de cardápio';

NOTIFY pgrst, 'reload schema';
