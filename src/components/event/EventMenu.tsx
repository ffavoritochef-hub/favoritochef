'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  MENU_CATEGORIES,
  type MenuCategory,
  type MenuItem,
  groupMenu,
  missingMenuColumn,
  normalizeMenu,
} from '@/lib/event-menu';
import { pdfSlug, sharePdf } from '@/lib/share-pdf';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ChevronDown, ChevronUp, Loader2, Plus, Share2, UtensilsCrossed, X } from 'lucide-react';
import { toast } from 'sonner';

interface Props {
  eventId: string;
  eventName: string;
  clientName?: string | null;
  initialMenu: unknown;
}

const categoryTone: Record<MenuCategory, string> = {
  Entradas: 'bg-amber-50 text-amber-800 border-amber-200',
  'Mesa Buffet': 'bg-primary/10 text-primary border-primary/20',
  Complementos: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

/** Cardápio do buffet do evento por categoria + PDF da proposta para WhatsApp. */
export function EventMenu({ eventId, eventName, clientName, initialMenu }: Props) {
  const [items, setItems] = useState<MenuItem[]>(() => normalizeMenu(initialMenu));
  const [category, setCategory] = useState<MenuCategory>(MENU_CATEGORIES[0]);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);

  async function save(next: MenuItem[]) {
    const prev = items;
    setItems(next);
    setSaving(true);
    const { error } = await supabase.from('events').update({ buffet_menu: next }).eq('id', eventId);
    setSaving(false);
    if (error) {
      setItems(prev);
      toast.error(
        missingMenuColumn(error.message)
          ? 'Falta aplicar a migração 0018 (cardápio do evento) no Supabase.'
          : 'Erro ao salvar o cardápio: ' + error.message,
      );
      return false;
    }
    return true;
  }

  async function add() {
    const clean = name.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    if (items.some((i) => i.category === category && i.name.toLowerCase() === clean.toLowerCase())) {
      toast.error(`"${clean}" já está em ${category}.`);
      return;
    }
    if (await save([...items, { category, name: clean }])) setName('');
  }

  function remove(target: MenuItem) {
    save(items.filter((i) => i !== target));
  }

  /** Troca o item de lugar com o vizinho da mesma categoria. */
  function move(target: MenuItem, dir: -1 | 1) {
    const same = items.filter((i) => i.category === target.category);
    const pos = same.indexOf(target);
    const other = same[pos + dir];
    if (!other) return;
    const next = [...items];
    const a = next.indexOf(target);
    const b = next.indexOf(other);
    [next[a], next[b]] = [next[b], next[a]];
    save(next);
  }

  async function sharePdfProposal() {
    if (items.length === 0) {
      toast.error('Adicione itens ao cardápio antes de gerar a proposta.');
      return;
    }
    setSharing(true);
    try {
      const text = [
        `Proposta de cardápio - ${eventName}`,
        clientName ? `Cliente: ${clientName}` : '',
        ...groupMenu(items).map((g) => `${g.category}: ${g.items.length} ${g.items.length === 1 ? 'item' : 'itens'}`),
      ].filter(Boolean).join('\n');
      const r = await sharePdf(
        `/api/events/${eventId}/menu-pdf`,
        `cardapio-${pdfSlug(eventName || 'evento')}.pdf`,
        `Proposta de cardápio - ${eventName}`,
        text,
      );
      if (r === 'downloaded') toast.success('PDF baixado. Anexe o arquivo na conversa do WhatsApp.');
    } catch (e) {
      toast.error((e as Error).message || 'Falha ao gerar o PDF.');
    } finally {
      setSharing(false);
    }
  }

  return (
    <Card className="bg-white border-border shadow-card rounded-2xl overflow-hidden">
      <CardHeader className="bg-slate-50/60 border-b border-border px-5 sm:px-8 py-5 sm:py-6 lg:px-5 lg:py-3.5">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2.5 text-lg sm:text-xl text-slate-900 lg:text-base">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 border border-amber-200 lg:size-8">
                <UtensilsCrossed className="size-5" />
              </span>
              Cardápio do Buffet
              {saving && <Loader2 className="size-4 animate-spin text-slate-400" />}
            </CardTitle>
            <CardDescription className="mt-2 text-slate-500 text-sm pl-12 sm:pl-[52px] lg:pl-[42px]">
              O que vai ter no buffet: entradas, mesa buffet e complementos.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={sharing || items.length === 0}
            onClick={sharePdfProposal}
            className="h-10 w-full sm:w-auto rounded-xl border-[#25D366]/40 font-semibold text-[#128C7E] hover:bg-[#25D366] hover:text-white"
          >
            {sharing ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />}
            PDF da proposta / WhatsApp
          </Button>
        </div>
      </CardHeader>
      <CardContent className="px-5 sm:px-8 py-5 sm:py-6 space-y-5 lg:px-5 lg:py-3.5">
        <form
          className="flex flex-col sm:flex-row gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Select value={category} onValueChange={(v) => setCategory(v as MenuCategory)}>
            <SelectTrigger className="h-11 w-full sm:w-48 rounded-xl lg:h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MENU_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={200}
            placeholder="Ex.: Panceta com geleia"
            className="h-11 flex-1 rounded-xl lg:h-10"
          />
          <Button
            type="submit"
            disabled={saving || !name.trim()}
            className="h-11 rounded-xl bg-primary hover:bg-primary-dark text-white font-semibold px-5 lg:h-10"
          >
            <Plus className="size-4" />
            Adicionar
          </Button>
        </form>

        {items.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-slate-500">
            Nenhum item ainda. Escolha a categoria, digite o item e toque em Adicionar.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            {MENU_CATEGORIES.map((cat) => {
              const list = items.filter((i) => i.category === cat);
              return (
                <div key={cat} className="rounded-2xl border border-border p-3 sm:p-4">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className={`rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider ${categoryTone[cat]}`}>
                      {cat}
                    </span>
                    <span className="text-xs text-slate-400 font-semibold">{list.length}</span>
                  </div>
                  {list.length === 0 ? (
                    <p className="text-xs text-slate-400 italic px-1">Nenhum item.</p>
                  ) : (
                    <ul className="space-y-1">
                      {list.map((it, idx) => (
                        <li
                          key={`${it.category}-${it.name}`}
                          className="group flex items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-slate-50"
                        >
                          <span className="flex-1 text-sm text-slate-800 break-words">{it.name}</span>
                          <button
                            type="button"
                            aria-label="Subir"
                            disabled={saving || idx === 0}
                            onClick={() => move(it, -1)}
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                          >
                            <ChevronUp className="size-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Descer"
                            disabled={saving || idx === list.length - 1}
                            onClick={() => move(it, 1)}
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                          >
                            <ChevronDown className="size-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remover ${it.name}`}
                            disabled={saving}
                            onClick={() => remove(it)}
                            className="p-1 text-slate-400 hover:text-destructive disabled:opacity-30"
                          >
                            <X className="size-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
