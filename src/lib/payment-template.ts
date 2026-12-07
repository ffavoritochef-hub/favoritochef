// Modelo de parcelas do buffet (tenants.payment_template). Sem dependências de React/Supabase.

export type DueKind = 'ato' | 'antes' | 'dia';
export type TemplateRow = { description: string; percent: number; due: DueKind; days?: number };

export const DUE_LABELS: Record<DueKind, string> = {
  ato: 'Na contratação',
  antes: 'Dias antes do evento',
  dia: 'No dia do evento',
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function normalizeTemplate(raw: unknown): TemplateRow[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r) => {
      const o = (r || {}) as Record<string, unknown>;
      const due: DueKind = o.due === 'antes' || o.due === 'dia' ? o.due : 'ato';
      const row: TemplateRow = {
        description: String(o.description ?? '').trim().slice(0, 80),
        percent: round2(Math.max(0, Math.min(100, Number(o.percent) || 0))),
        due,
      };
      if (due === 'antes') row.days = Math.max(1, Math.min(365, Math.round(Number(o.days) || 0) || 1));
      return row;
    })
    .filter((r) => r.percent > 0)
    .slice(0, 12);
}

export const templateTotal = (rows: TemplateRow[]) => round2(rows.reduce((a, r) => a + (r.percent || 0), 0));

/** "20% / 40% / 40%" para o botão. */
export const templateSummary = (rows: TemplateRow[]) => rows.map((r) => `${String(r.percent).replace('.', ',')}%`).join(' / ');

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Gera as parcelas do evento a partir do modelo. Vencimento que cairia antes de hoje vira hoje.
 * A última parcela absorve o arredondamento para a soma bater com o valor fechado.
 */
export function applyTemplate(rows: TemplateRow[], agreed: number, eventDate: string | null, today: string) {
  const day = eventDate || today;
  const [y, m, d] = day.split('-').map(Number);
  let used = 0;
  return rows.map((r, i) => {
    const due =
      r.due === 'ato' ? today : r.due === 'dia' ? day : iso(new Date(y, m - 1, d - (r.days || 0)));
    const isLast = i === rows.length - 1 && templateTotal(rows) === 100;
    const amount = isLast ? round2(agreed - used) : round2((agreed * r.percent) / 100);
    used += amount;
    const fallback = r.due === 'ato' ? 'Entrada' : r.due === 'dia' ? 'No dia do evento' : `${r.days} dias antes do evento`;
    return { description: r.description || fallback, due_date: due < today ? today : due, percent: r.percent, amount };
  });
}
