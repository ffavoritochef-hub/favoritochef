-- =====================================================================
-- Migration 0018: cardápio do buffet no evento
-- ---------------------------------------------------------------------
-- buffet_menu: itens do buffet por categoria, na ordem de exibição:
--   [{"category": "Entradas", "name": "Panceta com geleia"}, ...]
-- Usado na tela do evento e no PDF da proposta de cardápio.
-- Aplicar no Supabase SQL Editor. Idempotente.
-- =====================================================================

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS buffet_menu JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_buffet_menu_check') THEN
    ALTER TABLE public.events ADD CONSTRAINT events_buffet_menu_check
      CHECK (jsonb_typeof(buffet_menu) = 'array' AND pg_column_size(buffet_menu) <= 100000);
  END IF;
END $$;

COMMENT ON COLUMN public.events.buffet_menu IS 'Cardápio do buffet: [{"category": "Entradas", "name": "Panceta com geleia"}]';

NOTIFY pgrst, 'reload schema';
