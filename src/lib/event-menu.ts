// Cardápio do buffet no evento (events.buffet_menu). Sem dependências de React/Supabase.

/** Categorias na ordem em que aparecem na tela e no PDF. */
export const MENU_CATEGORIES = ['Entradas', 'Mesa Buffet', 'Complementos'] as const;
export type MenuCategory = (typeof MENU_CATEGORIES)[number];

export type MenuItem = { category: MenuCategory; name: string };

const MAX_ITEMS = 300;
const MAX_NAME = 200;

/** Limpa o que veio do banco/formulário: categoria válida, nome não vazio, sem excesso. */
export function normalizeMenu(raw: unknown): MenuItem[] {
  if (!Array.isArray(raw)) return [];
  const out: MenuItem[] = [];
  for (const r of raw) {
    const category = (r as { category?: unknown })?.category;
    const name = String((r as { name?: unknown })?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
    if (!name || !MENU_CATEGORIES.includes(category as MenuCategory)) continue;
    out.push({ category: category as MenuCategory, name });
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

/** Agrupa na ordem fixa das categorias, mantendo a ordem dos itens dentro de cada uma. */
export function groupMenu(items: MenuItem[]): { category: MenuCategory; items: string[] }[] {
  return MENU_CATEGORIES.map((category) => ({
    category,
    items: items.filter((i) => i.category === category).map((i) => i.name),
  })).filter((g) => g.items.length > 0);
}

/** Erro do PostgREST quando a migração 0018/0019 ainda não foi aplicada. */
export function missingMenuColumn(message: string | undefined) {
  return !!message && /(buffet_menu|menu_notes|extra_hour|proposal_tagline)/i.test(message) && /column|schema/i.test(message);
}

type ProposalDefaults = {
  menu_notes_default?: string | null;
  extra_hour_enabled?: boolean | null;
  extra_hour_value?: number | string | null;
} | null | undefined;
type ProposalOverrides = {
  menu_notes?: string | null;
  extra_hour_enabled?: boolean | null;
  extra_hour_value?: number | string | null;
} | null | undefined;

/** Dados da proposta do evento: o que o evento definiu, senão o padrão do buffet. */
export function resolveProposalInfo(ev: ProposalOverrides, tenant: ProposalDefaults) {
  const enabled = ev?.extra_hour_enabled ?? tenant?.extra_hour_enabled ?? false;
  const value = Number(ev?.extra_hour_value ?? tenant?.extra_hour_value ?? 0) || 0;
  return {
    notes: ev?.menu_notes ?? tenant?.menu_notes_default ?? '',
    extraHourEnabled: !!enabled,
    extraHourValue: value,
  };
}

export const splitLines = (t: string | null | undefined) =>
  (t || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 40);

/** "3 Garçom · 2 Cozinheira" a partir das funções da equipe do evento. */
export function teamRoles(roles: (string | null | undefined)[]): string {
  const count = new Map<string, number>();
  roles.forEach((r) => {
    const k = (r || '').trim();
    if (k) count.set(k, (count.get(k) || 0) + 1);
  });
  return [...count.entries()].map(([r, n]) => `${n} ${r}`).join('  ·  ');
}
