import { NextResponse } from 'next/server';
import { isUuid, requireUser, userTenant } from '@/lib/server-supabase';
import { buildEventMenuPdf } from '@/lib/event-menu-pdf';
import { groupMenu, missingMenuColumn, normalizeMenu } from '@/lib/event-menu';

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
    const [evRes, brandRes] = await Promise.all([
      db.from('events')
        .select('id, name, type, date, start_time, end_time, address, guest_count, buffet_menu, client:clients(name)')
        .eq('id', eventId).eq('tenant_id', tenant.id).maybeSingle(),
      db.from('tenants').select('name, primary_color').eq('id', tenant.id).maybeSingle(),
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
    } | null;
    if (!ev) return NextResponse.json({ error: 'Evento não encontrado.' }, { status: 404 });

    const groups = groupMenu(normalizeMenu(ev.buffet_menu));
    if (groups.length === 0) return NextResponse.json({ error: 'Adicione itens ao cardápio antes de gerar a proposta.' }, { status: 400 });

    const pdf = await buildEventMenuPdf({
      brandName: brandRes.data?.name || tenant.name || 'Buffet',
      brandColor: brandRes.data?.primary_color,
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
