import { authFetch } from '@/lib/api-client';

/**
 * Baixa um PDF protegido e abre o "compartilhar" do aparelho (WhatsApp etc.).
 * Sem suporte a compartilhar arquivo (ex.: computador): baixa o PDF e abre o
 * WhatsApp Web com o resumo em texto. Retorna 'shared' | 'downloaded' | 'cancelled'.
 */
export async function sharePdf(url: string, filename: string, title: string, text: string) {
  const res = await authFetch(url);
  if (!res.ok) {
    let msg = 'Falha ao gerar o PDF.';
    try {
      msg = (await res.json()).error || msg;
    } catch {}
    throw new Error(msg);
  }
  const blob = await res.blob();
  const file = new File([blob], filename, { type: 'application/pdf' });

  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title, text });
      return 'shared' as const;
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return 'cancelled' as const;
    }
  }
  const obj = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = obj;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(obj), 60_000);
  window.open(`https://wa.me/?text=${encodeURIComponent(text + '\n\n(PDF em anexo)')}`, '_blank');
  return 'downloaded' as const;
}

export const pdfSlug = (s: string) =>
  s.normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'arquivo';
