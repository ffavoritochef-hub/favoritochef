'use client';

import { useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/contexts/TenantContext';
import {
  type EventPhoto,
  MAX_EVENT_PHOTOS,
  normalizePhotos,
  removeEventPhotoFile,
  uploadEventPhoto,
} from '@/lib/event-photos';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ChevronLeft, ChevronRight, ImagePlus, Images, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

interface Props {
  eventId: string;
  initialPhotos: unknown;
}

const missingColumn = (m?: string) => !!m && /menu_photos/i.test(m) && /column|schema/i.test(m);

/** Fotos dos pratos do evento, que vão no fim do PDF da proposta de cardápio. */
export function EventPhotos({ eventId, initialPhotos }: Props) {
  const { tenant } = useTenant();
  const fileRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<EventPhoto[]>(() => normalizePhotos(initialPhotos));
  const [uploading, setUploading] = useState(0);
  const [saving, setSaving] = useState(false);
  const [toRemove, setToRemove] = useState<EventPhoto | null>(null);
  const busy = saving || uploading > 0;

  async function persist(next: EventPhoto[]) {
    setSaving(true);
    const { error } = await supabase.from('events').update({ menu_photos: next }).eq('id', eventId);
    setSaving(false);
    if (error) {
      toast.error(
        missingColumn(error.message)
          ? 'Falta aplicar a migração 0022 (fotos do evento) no Supabase.'
          : 'Erro ao salvar as fotos: ' + error.message,
      );
      return false;
    }
    setPhotos(next);
    return true;
  }

  async function addFiles(list: FileList | null) {
    if (!list?.length || !tenant) return;
    const room = MAX_EVENT_PHOTOS - photos.length;
    if (room <= 0) {
      toast.error(`Máximo de ${MAX_EVENT_PHOTOS} fotos por evento.`);
      return;
    }
    const files = Array.from(list).slice(0, room);
    if (list.length > room) toast.message(`Só cabem mais ${room} foto(s); as demais foram ignoradas.`);
    setUploading(files.length);
    const added: EventPhoto[] = [];
    for (const f of files) {
      try {
        added.push({ url: await uploadEventPhoto(tenant.id, eventId, f), caption: '' });
      } catch (e) {
        toast.error(`${f.name}: ${(e as Error).message || 'falha no envio'}`);
      }
      setUploading((n) => n - 1);
    }
    if (fileRef.current) fileRef.current.value = '';
    if (added.length === 0) return;
    if (!(await persist([...photos, ...added]))) {
      added.forEach((p) => removeEventPhotoFile(p.url));
      return;
    }
    toast.success(added.length === 1 ? 'Foto adicionada.' : `${added.length} fotos adicionadas.`);
  }

  async function remove(target: EventPhoto) {
    if (await persist(photos.filter((p) => p !== target))) removeEventPhotoFile(target.url);
  }

  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= photos.length) return;
    const next = [...photos];
    [next[i], next[j]] = [next[j], next[i]];
    persist(next);
  }

  function saveCaption(i: number, caption: string) {
    const clean = caption.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (clean === photos[i].caption) return;
    persist(photos.map((p, j) => (j === i ? { ...p, caption: clean } : p)));
  }

  return (
    <Card className="bg-white border-border shadow-card rounded-2xl overflow-hidden">
      <CardHeader className="bg-slate-50/60 border-b border-border px-5 sm:px-8 py-5 sm:py-6 lg:px-5 lg:py-3.5">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2.5 text-lg sm:text-xl text-slate-900 lg:text-base">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-rose-100 text-rose-700 border border-rose-200 lg:size-8">
                <Images className="size-5" />
              </span>
              Fotos dos pratos
              {busy && <Loader2 className="size-4 animate-spin text-slate-400" />}
            </CardTitle>
            <CardDescription className="mt-2 text-slate-500 text-sm pl-12 sm:pl-[52px] lg:pl-[42px]">
              Vão no fim do PDF da proposta de cardápio. Até {MAX_EVENT_PHOTOS} fotos.
            </CardDescription>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/heic,image/heif"
            multiple
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
          <Button
            type="button"
            disabled={busy || photos.length >= MAX_EVENT_PHOTOS}
            onClick={() => fileRef.current?.click()}
            className="h-10 w-full sm:w-auto rounded-xl font-semibold"
          >
            {uploading > 0 ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
            {uploading > 0 ? `Enviando ${uploading}...` : 'Adicionar fotos'}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="px-5 sm:px-8 py-5 sm:py-6 lg:px-5 lg:py-3.5">
        {photos.length === 0 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="w-full rounded-2xl border border-dashed border-border p-8 text-center text-sm text-slate-500 hover:bg-slate-50"
          >
            <ImagePlus className="mx-auto mb-2 size-8 text-slate-300" />
            Nenhuma foto ainda. Toque para escolher as fotos dos pratos.
          </button>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {photos.map((p, i) => (
              <div key={p.url} className="rounded-xl border border-border overflow-hidden bg-white">
                <div className="relative aspect-[4/3] bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={p.caption || `Foto ${i + 1}`} className="absolute inset-0 size-full object-cover" />
                  <div className="absolute inset-x-0 bottom-0 flex justify-between p-1.5 bg-gradient-to-t from-black/50 to-transparent">
                    <div className="flex gap-1">
                      <button
                        type="button"
                        aria-label="Mover para a esquerda"
                        disabled={busy || i === 0}
                        onClick={() => move(i, -1)}
                        className="rounded-md bg-white/90 p-1 text-slate-700 disabled:opacity-40"
                      >
                        <ChevronLeft className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Mover para a direita"
                        disabled={busy || i === photos.length - 1}
                        onClick={() => move(i, 1)}
                        className="rounded-md bg-white/90 p-1 text-slate-700 disabled:opacity-40"
                      >
                        <ChevronRight className="size-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      aria-label="Remover foto"
                      disabled={busy}
                      onClick={() => setToRemove(p)}
                      className="rounded-md bg-white/90 p-1 text-destructive disabled:opacity-40"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
                <input
                  defaultValue={p.caption}
                  maxLength={80}
                  placeholder="Legenda (opcional)"
                  onBlur={(e) => saveCaption(i, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                  className="w-full border-t border-border px-2 py-1.5 text-sm outline-none focus:bg-slate-50"
                />
              </div>
            ))}
          </div>
        )}
      </CardContent>
      <ConfirmDialog
        open={!!toRemove}
        onOpenChange={(v) => !v && setToRemove(null)}
        title="Remover foto?"
        description="A foto sai do evento e da proposta."
        confirmText="Remover"
        variant="destructive"
        onConfirm={async () => {
          if (toRemove) await remove(toRemove);
          setToRemove(null);
        }}
      />
    </Card>
  );
}
