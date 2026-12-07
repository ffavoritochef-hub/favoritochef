-- =====================================================================
-- Migration 0019: dados da proposta de cardápio (por buffet e por evento)
-- ---------------------------------------------------------------------
-- tenants (padrão de cada buffet, em Configurações):
--   proposal_tagline    : frase/slogan do cabeçalho da proposta (uma por linha)
--   menu_notes_default  : observações padrão da proposta (uma por linha)
--   extra_hour_enabled  : cobra horas adicionais?
--   extra_hour_value    : valor de cada hora adicional (R$)
-- events (ajuste do evento; NULL = usa o padrão do buffet):
--   menu_notes, extra_hour_enabled, extra_hour_value
-- CNPJ vem de tenants.document, equipe de event_employees e
-- pagamento de event_installments.
-- Aplicar no Supabase SQL Editor. Idempotente.
-- =====================================================================

ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS proposal_tagline TEXT NULL;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS menu_notes_default TEXT NULL;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS extra_hour_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS extra_hour_value NUMERIC(12,2) NULL;

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS menu_notes TEXT NULL;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS extra_hour_enabled BOOLEAN NULL;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS extra_hour_value NUMERIC(12,2) NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_extra_hour_value_check') THEN
    ALTER TABLE public.events ADD CONSTRAINT events_extra_hour_value_check CHECK (extra_hour_value IS NULL OR extra_hour_value >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenants_extra_hour_value_check') THEN
    ALTER TABLE public.tenants ADD CONSTRAINT tenants_extra_hour_value_check CHECK (extra_hour_value IS NULL OR extra_hour_value >= 0);
  END IF;
END $$;

COMMENT ON COLUMN public.tenants.proposal_tagline IS 'Frase/slogan do cabeçalho da proposta, uma por linha';
COMMENT ON COLUMN public.tenants.menu_notes_default IS 'Observações padrão da proposta de cardápio, uma por linha';
COMMENT ON COLUMN public.tenants.extra_hour_enabled IS 'Se o buffet cobra horas adicionais (mostra na proposta)';
COMMENT ON COLUMN public.tenants.extra_hour_value IS 'Valor padrão da hora adicional (R$)';
COMMENT ON COLUMN public.events.menu_notes IS 'Observações da proposta deste evento (NULL = padrão do buffet)';
COMMENT ON COLUMN public.events.extra_hour_enabled IS 'Cobra hora adicional neste evento (NULL = padrão do buffet)';
COMMENT ON COLUMN public.events.extra_hour_value IS 'Valor da hora adicional deste evento (NULL = padrão do buffet)';

NOTIFY pgrst, 'reload schema';
