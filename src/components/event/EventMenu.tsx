'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  MENU_CATEGORIES,
  type MenuCategory,
  type MenuItem,
  groupMenu,
  missingMenuColumn,
  eventDuration,
  normalizeMenu,
  personPricing,
  resolveProposalInfo,
} from '@/lib/event-menu';
import { useTenant } from '@/contexts/TenantContext';
import { pdfSlug, sharePdf } from '@/lib/share-pdf';
import { formatMoneyInput, parseMoney } from '@/lib/expenses';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CalendarClock, ChevronDown, ChevronUp, HardHat, Loader2, Plus, Save, Share2, UtensilsCrossed, X } from 'lucide-react';
import { toast } from 'sonner';

interface Props {
  eventId: string;
  eventName: string;
  clientName?: string | null;
  initialMenu: unknown;
  /** Ajustes salvos no evento (NULL = usa o padrão do buffet em Configurações). */
  initialNotes?: string | null;
  initialExtraHourEnabled?: boolean | null;
  initialExtraHour?: number | null;
  /** Equipe e parcelas já cadastradas no evento (vão para o PDF). */
  teamCount: number;
  installmentsCount: number;
  agreedValue: number;
  guestCount: number;
  startTime?: string | null;
  endTime?: string | null;
  initialPrice?: number | null;
  initialDiscount?: number | null;
  initialDiscountLabel?: string | null;
  onOpenSchedule: () => void;
  /** Recarrega o evento (após mudar o valor fechado). */
  onChanged: () => void;
}

const textareaCls =
  'w-full rounded-xl border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';
const formatCurrency = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const categoryTone: Record<MenuCategory, string> = {
  Entradas: 'bg-amber-50 text-amber-800 border-amber-200',
  'Mesa Buffet': 'bg-primary/10 text-primary border-primary/20',
  Complementos: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

/** Cardápio do buffet do evento por categoria + PDF da proposta para WhatsApp. */
export function EventMenu({
  eventId,
  eventName,
  clientName,
  initialMenu,
  initialNotes,
  initialExtraHourEnabled,
  initialExtraHour,
  teamCount,
  installmentsCount,
  agreedValue,
  guestCount,
  startTime,
  endTime,
  initialPrice,
  initialDiscount,
  initialDiscountLabel,
  onOpenSchedule,
  onChanged,
}: Props) {
  const [items, setItems] = useState<MenuItem[]>(() => normalizeMenu(initialMenu));
  const [category, setCategory] = useState<MenuCategory>(MENU_CATEGORIES[0]);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  // O que o evento não ajustou vem do padrão do buffet (Configurações > Proposta).
  const { tenant } = useTenant();
  const [initialInfo] = useState(() =>
    resolveProposalInfo(
      { menu_notes: initialNotes, extra_hour_enabled: initialExtraHourEnabled, extra_hour_value: initialExtraHour },
      tenant,
    ),
  );
  const [notes, setNotes] = useState(initialInfo.notes);
  const [hourOn, setHourOn] = useState(initialInfo.extraHourEnabled);
  const [extraHour, setExtraHour] = useState(formatMoneyInput(initialInfo.extraHourValue));
  const [price, setPrice] = useState(formatMoneyInput(Number(initialPrice || 0)));
  const [discount, setDiscount] = useState(formatMoneyInput(Number(initialDiscount || 0)));
  const [discountLabel, setDiscountLabel] = useState(initialDiscountLabel || '');
  const [saved, setSaved] = useState({
    notes: initialInfo.notes,
    on: initialInfo.extraHourEnabled,
    hour: initialInfo.extraHourValue,
    price: Number(initialPrice || 0),
    discount: Number(initialDiscount || 0),
    discountLabel: (initialDiscountLabel || '').trim(),
  });
  const [savingInfo, setSavingInfo] = useState(false);
  const [applyingTotal, setApplyingTotal] = useState(false);
  const infoDirty =
    notes.trim() !== saved.notes.trim() ||
    hourOn !== saved.on ||
    parseMoney(extraHour) !== saved.hour ||
    parseMoney(price) !== saved.price ||
    parseMoney(discount) !== saved.discount ||
    discountLabel.trim() !== saved.discountLabel;
  const duration = eventDuration(startTime, endTime);
  const pricing = personPricing(parseMoney(price), parseMoney(discount), guestCount);

  async function saveInfo(silent = false) {
    const next = {
      notes: notes.trim(),
      on: hourOn,
      hour: parseMoney(extraHour),
      price: parseMoney(price),
      discount: parseMoney(discount),
      discountLabel: discountLabel.trim(),
    };
    if (next.on && !(next.hour > 0)) {
      toast.error('Informe o valor da hora adicional ou desmarque a opção.');
      return false;
    }
    if (next.discount > 0 && next.discount > next.price) {
      toast.error('O desconto por pessoa não pode ser maior que o preço por pessoa.');
      return false;
    }
    setSavingInfo(true);
    const { error } = await supabase
      .from('events')
      .update({
        menu_notes: next.notes,
        extra_hour_enabled: next.on,
        extra_hour_value: next.hour || null,
        price_per_person: next.price || null,
        discount_per_person: next.discount || null,
        discount_label: next.discountLabel || null,
      })
      .eq('id', eventId);
    setSavingInfo(false);
    if (error) {
      toast.error(
        missingMenuColumn(error.message)
          ? 'Falta aplicar as migrações 0019 e 0021 (dados da proposta de cardápio) no Supabase.'
          : 'Erro ao salvar: ' + error.message,
      );
      return false;
    }
    setSaved(next);
    setExtraHour(formatMoneyInput(next.hour));
    setPrice(formatMoneyInput(next.price));
    setDiscount(formatMoneyInput(next.discount));
    if (!silent) toast.success('Dados da proposta salvos.');
    return true;
  }

  /** Troca o valor fechado do evento pelo total calculado por pessoa. */
  async function useAsAgreed() {
    if (!pricing || !(pricing.total > 0)) return;
    if (infoDirty && !(await saveInfo(true))) return;
    setApplyingTotal(true);
    const { error } = await supabase.from('events').update({ agreed_value: pricing.total }).eq('id', eventId);
    setApplyingTotal(false);
    if (error) {
      toast.error('Erro ao atualizar o valor fechado: ' + error.message);
      return;
    }
    toast.success(`Valor fechado atualizado para ${formatCurrency(pricing.total)}.`);
    onChanged();
  }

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
      if (infoDirty && !(await saveInfo(true))) return;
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

        <div className="rounded-2xl border border-border bg-slate-50/50 p-4 space-y-4">
          <p className="text-sm font-bold text-slate-700 uppercase tracking-wider">Dados da proposta</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hourOn}
                  onChange={(e) => setHourOn(e.target.checked)}
                  className="size-4 rounded border-border accent-primary"
                />
                Cobrar hora adicional
              </label>
              <Input
                id="extra_hour"
                inputMode="decimal"
                placeholder="Valor da hora (ex.: 300,00)"
                value={extraHour}
                disabled={!hourOn}
                onChange={(e) => setExtraHour(e.target.value)}
                className="h-11 rounded-xl bg-white lg:h-10"
              />
            </div>
            <div className="rounded-xl border border-border bg-white p-3 text-sm">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <HardHat className="size-3.5" /> Equipe (do evento)
              </p>
              <p className="mt-1 font-semibold text-slate-800">
                {teamCount ? `${teamCount} ${teamCount === 1 ? 'funcionário' : 'funcionários'}` : 'Nenhum escalado'}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-white p-3 text-sm">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <CalendarClock className="size-3.5" /> Pagamento
              </p>
              <p className="mt-1 font-semibold text-slate-800">
                {formatCurrency(agreedValue)} · {installmentsCount ? `${installmentsCount} parcela(s)` : 'sem cronograma'}
              </p>
              <button type="button" onClick={onOpenSchedule} className="mt-1 text-xs font-semibold text-primary hover:underline">
                {installmentsCount ? 'Editar cronograma' : 'Montar cronograma'}
              </button>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-white p-3 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Preço por pessoa</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="price_pp">Preço (R$)</Label>
                <Input
                  id="price_pp"
                  inputMode="decimal"
                  placeholder="Ex.: 90,00"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="h-11 rounded-xl lg:h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="discount_pp">Desconto (R$)</Label>
                <Input
                  id="discount_pp"
                  inputMode="decimal"
                  placeholder="Ex.: 20,00"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="h-11 rounded-xl lg:h-10"
                />
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="discount_label">Motivo do desconto</Label>
                <Input
                  id="discount_label"
                  maxLength={80}
                  placeholder="Ex.: Indicação ou primeiro evento"
                  value={discountLabel}
                  onChange={(e) => setDiscountLabel(e.target.value)}
                  className="h-11 rounded-xl lg:h-10"
                />
              </div>
            </div>
            {pricing && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <p className="text-slate-700">
                  Preço final <b>{formatCurrency(pricing.final)}</b> por pessoa
                  {guestCount > 0 ? (
                    <>
                      {' '}× {guestCount} convidados = <b className="text-success">{formatCurrency(pricing.total)}</b>
                    </>
                  ) : (
                    <span className="text-warning"> (informe os convidados no evento para calcular o total)</span>
                  )}
                </p>
                {guestCount > 0 && Math.abs(pricing.total - agreedValue) >= 0.01 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={applyingTotal || savingInfo}
                    onClick={useAsAgreed}
                    className="rounded-lg font-semibold"
                  >
                    {applyingTotal && <Loader2 className="size-4 animate-spin" />}
                    Usar como valor fechado
                  </Button>
                )}
              </div>
            )}
            <p className="text-xs text-slate-500">
              Duração do evento (pelo horário): <b>{duration || 'informe início e término no evento'}</b>
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="menu_notes">Frases / observações (uma por linha)</Label>
            <textarea
              id="menu_notes"
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={`${textareaCls} bg-white`}
              placeholder="Ex.: Chegamos 2 horas antes para deixar tudo preparado"
            />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="text-xs text-slate-500">
              Vem preenchido com o padrão do buffet (Configurações). O PDF traz CNPJ e frase do buffet, a equipe e o
              cronograma de pagamento do evento.
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={savingInfo || !infoDirty}
              onClick={() => saveInfo()}
              className="h-10 rounded-xl font-semibold"
            >
              {savingInfo ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Salvar
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
