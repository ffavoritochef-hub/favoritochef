// Fotos dos pratos do evento (events.menu_photos), mostradas no PDF da proposta de cardápio.
import { supabase } from '@/lib/supabase';
import { resizeToJpegBlob } from '@/lib/image-utils';
import { SHOWCASE_BUCKET, storagePathFromUrl } from '@/lib/showcase';

export type EventPhoto = { url: string; caption: string };

export const MAX_EVENT_PHOTOS = 12;

export function normalizePhotos(raw: unknown): EventPhoto[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r) => ({
      url: String((r as { url?: unknown })?.url ?? '').trim(),
      caption: String((r as { caption?: unknown })?.caption ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
    }))
    .filter((p) => /^https:\/\//.test(p.url))
    .slice(0, MAX_EVENT_PHOTOS);
}

/** Envia a foto (reduzida para JPG) para a pasta do buffet e devolve a URL pública. */
export async function uploadEventPhoto(tenantId: string, eventId: string, file: File): Promise<string> {
  if (!/^image\/(png|jpe?g|webp|heic|heif)$/.test(file.type)) throw new Error('Use fotos JPG, PNG ou WEBP.');
  if (file.size > 20 * 1024 * 1024) throw new Error('Foto muito grande (máx. 20 MB).');
  const blob = await resizeToJpegBlob(file, 1400);
  const path = `${tenantId}/events/${eventId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from(SHOWCASE_BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return supabase.storage.from(SHOWCASE_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Apaga o arquivo do storage (silencioso se falhar). */
export async function removeEventPhotoFile(url: string) {
  const p = storagePathFromUrl(url);
  if (p) await supabase.storage.from(SHOWCASE_BUCKET).remove([p]).then(() => {}, () => {});
}
