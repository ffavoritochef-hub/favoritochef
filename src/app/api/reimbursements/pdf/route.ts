import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server-supabase';
import { buildReimbursementPdf, type ReimbursementStatement } from '@/lib/reimbursement-pdf';

export const dynamic = 'force-dynamic';

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * PDF "Reembolso + Lucro" de uma pessoa (?person=Nome).
 * Só dono do buffet ou usuário admin pode gerar (valores sensíveis).
 */
export async function GET(req: Request) {
  const auth = await requireUser(req);
  if (!auth) return NextResponse.json({ error: 'Sessão expirada ou inválida. Saia e entre novamente.' }, { status: 401 });
  const { user, db } = auth;

  const person = (new URL(req.url).searchParams.get('person') || '').trim();
  if (!person || person.length > 120) return NextResponse.json({ error: 'Informe a pessoa.' }, { status: 400 });

  // Dono ou admin do buffet
  const [{ data: own }, { data: member }] = await Promise.all([
    db.from('tenants').select('id, name, primary_color').eq('owner_id', user.id).maybeSingle(),
    db.from('tenant_members').select('tenant_id, role, active').eq('user_id', user.id).maybeSingle(),
  ]);
  let tenant = own as { id: string; name: string; primary_color: string | null } | null;
  if (!tenant && member?.active && member.role === 'admin') {
    const { data } = await db.from('tenants').select('id, name, primary_color').eq('id', member.tenant_id).maybeSingle();
    tenant = data as typeof tenant;
  }
  if (!tenant) return NextResponse.json({ error: 'Só o dono ou um administrador pode gerar este PDF.' }, { status: 403 });

  try {
    const sel = 'id, description, amount, date, status, paid_by, event_id, event:events(name, date, agreed_value)';
    const { data: pending, error } = await db
      .from('finance_transactions')
      .select(sel)
      .eq('tenant_id', tenant.id)
      .eq('type', 'payable')
      .not('paid_by', 'is', null)
      .in('status', ['pendente', 'atrasado']);
    if (error) throw error;

    // mesmo agrupamento do painel (nome sem espaços nas pontas)
    const norm = (s: string) => s.trim();
    const mine = ((pending as any[]) || []).filter((t) => norm(t.paid_by || '') === norm(person));
    if (mine.length === 0) return NextResponse.json({ error: `Nenhum reembolso pendente para ${person}.` }, { status: 404 });

    const eventIds = [...new Set(mine.map((t) => t.event_id).filter(Boolean))] as string[];
    const expByEvent = new Map<string, number>();
    if (eventIds.length) {
      const { data: evExp, error: e2 } = await db
        .from('finance_transactions')
        .select('amount, event_id')
        .eq('tenant_id', tenant.id)
        .eq('type', 'payable')
        .in('event_id', eventIds);
      if (e2) throw e2;
      ((evExp as any[]) || []).forEach((t) =>
        expByEvent.set(t.event_id, (expByEvent.get(t.event_id) || 0) + Number(t.amount || 0)),
      );
    }

    const item = (t: any) => ({ description: (t.description || 'Sem descrição').trim(), date: t.date, amount: Number(t.amount || 0) });
    const events: ReimbursementStatement['events'] = eventIds
      .map((id) => {
        const rows = mine.filter((t) => t.event_id === id).sort((a, b) => (a.date < b.date ? -1 : 1));
        const ev = rows[0].event || {};
        const agreed = Number(ev.agreed_value || 0);
        const totalExpenses = round(expByEvent.get(id) || 0);
        const profit = round(agreed - totalExpenses);
        return {
          name: ev.name || 'Evento',
          date: ev.date || null,
          agreed,
          totalExpenses,
          profit,
          profitShare: round(profit / 2),
          items: rows.map(item),
          reimburse: round(rows.reduce((a, t) => a + Number(t.amount || 0), 0)),
        };
      })
      .sort((a, b) => ((a.date || '') < (b.date || '') ? -1 : 1));
    const loose = mine.filter((t) => !t.event_id).sort((a, b) => (a.date < b.date ? -1 : 1)).map(item);

    const totalReimburse = round(mine.reduce((a, t) => a + Number(t.amount || 0), 0));
    const totalProfitShare = round(events.reduce((a, e) => a + e.profitShare, 0));
    const displayName = (mine[0].paid_by as string).trim();

    const pdf = await buildReimbursementPdf({
      brandName: tenant.name || 'Buffet',
      brandColor: tenant.primary_color,
      person: displayName,
      generatedAt: new Date(),
      events,
      loose,
      totalReimburse,
      totalProfitShare,
      total: round(totalReimburse + totalProfitShare),
    });
    const file = `reembolso-lucro-${displayName.normalize('NFD').replace(/[^\w]+/g, '-').replace(/-+$/, '').toLowerCase()}.pdf`;
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${file}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    console.error('reimbursement pdf', e);
    return NextResponse.json({ error: 'Erro ao gerar PDF.' }, { status: 500 });
  }
}
