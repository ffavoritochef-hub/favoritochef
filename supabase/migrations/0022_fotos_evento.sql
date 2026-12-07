-- =====================================================================
-- Migration 0022: fotos dos pratos por evento
-- ---------------------------------------------------------------------
-- menu_photos: fotos mostradas no fim da proposta de cardápio (PDF):
--   [{"url": "https://.../tenant-showcase/<tenant>/events/<evento>/x.jpg",
--     "caption": "Arroz com brócolis"}]
-- Arquivos no bucket tenant-showcase, pasta do buffet (políticas da 0008).
-- Aplicar no Supabase SQL Editor. Idempotente.
-- =====================================================================

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS menu_photos JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_menu_photos_check') THEN
    ALTER TABLE public.events ADD CONSTRAINT events_menu_photos_check
      CHECK (jsonb_typeof(menu_photos) = 'array' AND pg_column_size(menu_photos) <= 20000);
  END IF;
END $$;

COMMENT ON COLUMN public.events.menu_photos IS 'Fotos dos pratos da proposta: [{"url": "...", "caption": "..."}]';

NOTIFY pgrst, 'reload schema';
