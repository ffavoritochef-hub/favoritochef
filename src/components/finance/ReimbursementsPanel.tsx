'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { isPending } from '@/lib/expenses';
import { Button } from '@/components/ui/button';
import { CheckCircle2, Loader2, Minus, Plus, Share2, Wallet } from 'lucide-react';
import { useTenant } from '@/contexts/TenantContext';
import { authFetch } from '@/lib/api-client';
import { toast } from 'sonner';

type Tx = {
  id: string;
  type: string;
  description: string | null;
  amount: number;
  date: string;
  status: string | null;
  paid_by?: string | null;
  event_id?: string | null;
  event?: { name?: string | null; agreed_value?: number | null } | null;
};

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dateBR = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR');

/** Tudo o que alguém pagou do próprio bolso e ainda não foi devolvido. */
export function ReimbursementsPanel({
  transactions,
  onChanged,
}: {
  transactions: Tx[];
  onChanged: () => Promise<void> | void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const { role } = useTenant();
  const isAdmin = role === 'owner' || role === 'admin';

  /** Gera o PDF (reembolso + lucro) e abre o compartilhar do celular (WhatsApp). */
  async function sharePdf(g: { person: string; total: number; profitShare: number }) {
    setSharing(g.person);
    try {
      const res = await authFetch(`/api/reimbursements/pdf?person=${encodeURIComponent(g.person)}`);
      if (!res.ok) {
        let msg = 'Falha ao gerar o PDF.';
        try { msg = (await res.json()).error || msg; } catch {}
        throw new Error(msg);
      }
      const blob = await res.blob();
      const slug = g.person.normalize('NFD').replace(/[^\w]+/g, '-').replace(/-+$/, '').toLowerCase();
      const file = new File([blob], `reembolso-lucro-${slug}.pdf`, { type: 'application/pdf' });
      const text = [
        `Reembolso + Lucro - ${g.person}`,
        `Reembolso: ${brl(g.total)}`,
        `Lucro (dividido por 2): ${brl(g.profitShare)}`,
        `Total a receber: ${brl(g.total + g.profitShare)}`,
      ].join('\n');

      if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `Reembolso + Lucro - ${g.person}`, text });
          return;
        } catch (err: any) {
          if (err?.name === 'AbortError') return; // usuário cancelou
        }
      }
      // Sem compartilhar arquivo (ex.: computador): baixa o PDF e abre o WhatsApp com o resumo.
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      window.open(`https://wa.me/?text=${encodeURIComponent(text + '\n\n(PDF em anexo)')}`, '_blank');
      toast.success('PDF baixado. Anexe o arquivo na conversa do WhatsApp.');
    } catch (e: any) {
      toast.error(e.message || 'Falha ao gerar o PDF.');
    } finally {
      setSharing(null);
    }
  }

  // Lucro estimado por evento = valor fechado − todas as despesas do evento
  // (mesma conta da tela do evento).
  const eventProfit = useMemo(() => {
    const info = new Map<string, { name: string; agreed: number; expenses: number }>();
    transactions.forEach((t) => {
      if (!t.event_id) return;
      const cur = info.get(t.event_id) || {
        name: t.event?.name || 'Evento',
        agreed: Number(t.event?.agreed_value || 0),
        expenses: 0,
      };
      if (t.type === 'payable') cur.expenses += Number(t.amount || 0);
      info.set(t.event_id, cur);
    });
    return info;
  }, [transactions]);

  const groups = useMemo(() => {
    const map = new Map<string, Tx[]>();
    transactions
      .filter((t) => t.type === 'payable' && t.paid_by && isPending(t.status))
      .forEach((t) => {
        const k = t.paid_by!.trim();
        map.set(k, [...(map.get(k) || []), t]);
      });
    return [...map.entries()]
      .map(([person, items]) => {
        const eventIds = [...new Set(items.map((t) => t.event_id).filter(Boolean))] as string[];
        const shares = eventIds.map((id) => {
          const e = eventProfit.get(id)!;
          const share = Math.round(((e.agreed - e.expenses) / 2) * 100) / 100;
          return { id, name: e.name, share };
        });
        return {
          person,
          items: items.sort((a, b) => (a.date < b.date ? -1 : 1)),
          total: items.reduce((s, t) => s + Number(t.amount || 0), 0),
          shares,
          profitShare: shares.reduce((s, x) => s + x.share, 0),
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [transactions, eventProfit]);

  if (groups.length === 0) return null;
  const total = groups.reduce((s, g) => s + g.total, 0);

  async function settle(ids: string[], label: string) {
    setBusy(label);
    const { error } = await supabase
      .from('finance_transactions')
      .update({ status: 'pago' })
      .in('id', ids);
    setBusy(null);
    if (error) {
      toast.error('Erro: ' + error.message);
      return;
    }
    toast.success(`Reembolso registrado: ${label}.`);
    await onChanged();
  }

  return (
    <section className="rounded-2xl border-2 border-warning/40 bg-warning/5 p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-slate-900">
          <Wallet className="size-5 text-warning" />
          Reembolsos pendentes
        </h2>
        <span className="text-lg font-bold text-warning">{brl(total)}</span>
      </div>
      <p className="text-xs sm:text-sm text-slate-600">
        Despesas que alguém pagou do próprio bolso e ainda precisam ser devolvidas.
      </p>

      <div className="space-y-2">
        {groups.map((g) => {
          const expanded = open === g.person;
          return (
            <div key={g.person} className="rounded-xl border border-warning/25 bg-white">
              <div className="flex flex-wrap items-center gap-3 p-3">
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : g.person)}
                  className="flex flex-1 min-w-0 items-center gap-2 text-left"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-warning/40 text-warning">
                    {expanded ? <Minus className="size-4" /> : <Plus className="size-4" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold text-slate-900 truncate">
                      Devolver para {g.person}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {g.items.length} despesa{g.items.length > 1 ? 's' : ''} · toque para ver
                    </span>
                  </span>
                </button>
                <span className="font-bold text-warning">{brl(g.total)}</span>
                {isAdmin && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={sharing !== null}
                    onClick={() => sharePdf(g)}
                    className="h-9 rounded-lg border-[#25D366]/40 text-[#128C7E] hover:bg-[#25D366] hover:text-white"
                    aria-label={`Gerar PDF de ${g.person} e compartilhar no WhatsApp`}
                  >
                    {sharing === g.person ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />}
                    PDF / WhatsApp
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => settle(g.items.map((i) => i.id), g.person)}
                  className="h-9 rounded-lg bg-success hover:bg-success/90 text-white"
                >
                  <CheckCircle2 className="size-4" />
                  Reembolsei tudo
                </Button>
              </div>
              {expanded && (
                <ul className="divide-y divide-border border-t border-border">
                  {g.items.map((t) => (
                    <li key={t.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-800 break-words">
                          {t.description || 'Sem descrição'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {dateBR(t.date)}
                          {t.event_id && t.event?.name && (
                            <>
                              {' · '}
                              <Link
                                href={`/dashboard/events/${t.event_id}`}
                                className="text-primary font-semibold hover:underline"
                              >
                                {t.event.name}
                              </Link>
                            </>
                          )}
                        </p>
                      </div>
                      <span className="font-semibold text-slate-800 shrink-0">
                        {brl(Number(t.amount || 0))}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy !== null}
                        onClick={() => settle([t.id], t.description || g.person)}
                        className="h-8 shrink-0 rounded-lg border-success/30 text-success hover:bg-success hover:text-white"
                      >
                        Reembolsei
                      </Button>
                    </li>
                  ))}
                  <li className="space-y-1 bg-slate-50 px-3 py-2.5 text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Reembolso</span>
                      <span className="font-semibold text-slate-800">{brl(g.total)}</span>
                    </div>
                    {g.shares.map((s) => (
                      <div key={s.id} className="flex justify-between gap-2">
                        <span className="min-w-0 text-slate-600">
                          + {s.share >= 0 ? 'Lucro' : 'Prejuízo'} (dividido por 2) ·{' '}
                          <Link href={`/dashboard/events/${s.id}`} className="text-primary font-semibold hover:underline">
                            {s.name}
                          </Link>
                        </span>
                        <span className={`shrink-0 font-semibold ${s.share >= 0 ? 'text-success' : 'text-destructive'}`}>
                          {brl(s.share)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between gap-2 border-t border-border pt-1.5">
                      <span className="font-bold text-slate-900">Total para {g.person}</span>
                      <span className="font-bold text-slate-900">{brl(g.total + g.profitShare)}</span>
                    </div>
                  </li>
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
