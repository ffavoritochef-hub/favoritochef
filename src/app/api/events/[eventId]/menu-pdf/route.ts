import { NextResponse } from 'next/server';
import { isUuid, requireUser, userTenant } from '@/lib/server-supabase';
import { buildEventMenuPdf } from '@/lib/event-menu-pdf';
import { fetchImage } from '@/lib/proposal-pdf';
import { normalizePhotos } from '@/lib/event-photos';
import { groupMenu, missingMenuColumn, eventDuration, normalizeMenu, personPricing, resolveProposalInfo, splitLines, teamRoles } from '@/lib/event-menu';

export const dynamic = 'force-dynamic';

const hhmm = (t: string | null | undefined) => (t ? String(t).slice(0, 5) : '');

/** PDF "Proposta de cardápio": itens do buffet do evento separados por categoria. */
export async function GET(req: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const auth = await requireUser(req);
  if (!auth) return NextResponse.json({ error: 'Sessão expirada ou inválida. Saia e entre novamente.' }, { status: 401 });
  const { db } = auth;

  const { eventId } = await params;
  if (!isUuid(eventId)) return NextResponse.json({ error: 'Evento inválido.' }, { status: 400 });

  const tenant = await userTenant(db, 'eventos');
  if (tenant === 'forbidden') return NextResponse.json({ error: 'Você não tem acesso a eventos.' }, { status: 403 });
  if (!tenant) return NextResponse.json({ error: 'Buffet não encontrado.' }, { status: 403 });

  try {
    // select('*'): sem a migração 0019 as colunas novas só vêm vazias, sem erro.
    const [evRes, brandRes, teamRes, instRes] = await Promise.all([
      db.from('events').select('*, client:clients(name)').eq('id', eventId).eq('tenant_id', tenant.id).maybeSingle(),
      db.from('tenants').select('*').eq('id', tenant.id).maybeSingle(),
      db.from('event_employees').select('specific_role, employee:employees(role)').eq('event_id', eventId),
      db.from('event_installments').select('description, due_date, percent, amount').eq('event_id', eventId).order('due_date'),
    ]);
    if (evRes.error) {
      if (missingMenuColumn(evRes.error.message)) {
        return NextResponse.json({ error: 'Falta aplicar a migração 0018 (cardápio do evento) no Supabase.' }, { status: 500 });
      }
      throw evRes.error;
    }
    const ev = evRes.data as unknown as {
      name: string | null; type: string | null; date: string | null; start_time: string | null; end_time: string | null;
      address: string | null; guest_count: number | null; buffet_menu: unknown; client: { name: string | null } | null;
      agreed_value: number | null; menu_notes?: string | null; extra_hour_enabled?: boolean | null; extra_hour_value?: number | null;
      price_per_person?: number | null; discount_per_person?: number | null; discount_label?: string | null;
      menu_photos?: unknown;
    } | null;
    if (!ev) return NextResponse.json({ error: 'Evento não encontrado.' }, { status: 404 });

    const team = ((teamRes.data as { specific_role: string | null; employee: { role: string | null } | null }[]) || [])
      .map((t) => t.specific_role || t.employee?.role || '');
    const brand = brandRes.data as {
      name: string | null; primary_color: string | null; document: string | null; phone: string | null; logo_url: string | null;
      proposal_tagline?: string | null; menu_notes_default?: string | null;
      extra_hour_enabled?: boolean | null; extra_hour_value?: number | null;
    } | null;
    const info = resolveProposalInfo(ev, brand);
    const groups = groupMenu(normalizeMenu(ev.buffet_menu));
    if (groups.length === 0) return NextResponse.json({ error: 'Adicione itens ao cardápio antes de gerar a proposta.' }, { status: 400 });

    const photoList = normalizePhotos(ev.menu_photos);
    const [logo, ...photoBufs] = await Promise.all([
      fetchImage(brand?.logo_url, 'tenant-logos'),
      ...photoList.map((ph) => fetchImage(ph.url, 'tenant-showcase')),
    ]);
    const photos = photoList
      .map((ph, i) => ({ image: photoBufs[i], caption: ph.caption }))
      .filter((ph): ph is { image: Buffer; caption: string } => !!ph.image);
    const pdf = await buildEventMenuPdf({
      logo,
      photos,
      brandName: brand?.name || tenant.name || 'Buffet',
      brandColor: brand?.primary_color,
      brandDocument: brand?.document,
      brandPhone: brand?.phone,
      tagline: splitLines(brand?.proposal_tagline),
      generatedAt: new Date(),
      event: {
        name: ev.name || 'Evento',
        type: ev.type || 'Evento',
        date: ev.date || null,
        time: [hhmm(ev.start_time), hhmm(ev.end_time)].filter(Boolean).join(' às '),
        client: ev.client?.name || '-',
        guests: Number(ev.guest_count || 0),
        address: (ev.address || '').trim(),
      },
      groups,
      duration: eventDuration(ev.start_time, ev.end_time),
      pricing: (() => {
        const pr = personPricing(Number(ev.price_per_person || 0), Number(ev.discount_per_person || 0), Number(ev.guest_count || 0));
        return pr ? { ...pr, discountLabel: (ev.discount_label || '').trim() } : null;
      })(),
      team: { count: team.length, roles: teamRoles(team) },
      extraHourValue: info.extraHourEnabled ? info.extraHourValue : 0,
      total: Number(ev.agreed_value || 0),
      installments: ((instRes.data as { description: string; due_date: string; percent: number | null; amount: number }[]) || [])
        .map((i) => ({ description: i.description || 'Parcela', dueDate: i.due_date, percent: i.percent != null ? Number(i.percent) : null, amount: Number(i.amount || 0) })),
      notes: splitLines(info.notes),
    });
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="cardapio-evento-${eventId.slice(0, 8)}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    console.error('event menu pdf', e);
    return NextResponse.json({ error: 'Erro ao gerar PDF.' }, { status: 500 });
  }
}
