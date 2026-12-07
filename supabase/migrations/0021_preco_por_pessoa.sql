-- =====================================================================
-- Migration 0021: preço por pessoa na proposta de cardápio do evento
-- ---------------------------------------------------------------------
-- price_per_person    : preço por convidado (R$)
-- discount_per_person : desconto por convidado (R$)
-- discount_label      : motivo do desconto (ex.: Indicação ou primeiro evento)
-- Preço final = preço - desconto; total = preço final x convidados.
-- A duração do evento é calculada de start_time/end_time.
-- Aplicar no Supabase SQL Editor. Idempotente.
-- =====================================================================

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS price_per_person NUMERIC(12,2) NULL;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS discount_per_person NUMERIC(12,2) NULL;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS discount_label TEXT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_price_per_person_check') THEN
    ALTER TABLE public.events ADD CONSTRAINT events_price_per_person_check
      CHECK ((price_per_person IS NULL OR price_per_person >= 0) AND (discount_per_person IS NULL OR discount_per_person >= 0));
  END IF;
END $$;

COMMENT ON COLUMN public.events.price_per_person IS 'Preço por convidado mostrado na proposta de cardápio';
COMMENT ON COLUMN public.events.discount_per_person IS 'Desconto por convidado (R$)';
COMMENT ON COLUMN public.events.discount_label IS 'Motivo do desconto (ex.: Indicação ou primeiro evento)';

NOTIFY pgrst, 'reload schema';
