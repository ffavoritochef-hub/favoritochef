import { NextResponse } from 'next/server';
import { isUuid, requireUser } from '@/lib/server-supabase';
import { getAdminTenant } from '@/lib/admin-tenant';
import { buildEventSummaryPdf, type EventSummary } from '@/lib/event-summary-pdf';
import { isPending } from '@/lib/expenses';

export const dynamic = 'force-dynamic';

const round = (n: number) => Math.round(n * 100) / 100;
const hhmm = (t: string | null | undefined) => (t ? String(t).slice(0, 5) : '');

/** PDF "Resumo do evento": recebimentos, despesas (caixa / próprio bolso), lucro e divisão. Só dono/admin. */
export async function GET(req: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const auth = await requireUser(req);
  if (!auth) return NextResponse.json({ error: 'Sessão expirada ou inválida. Saia e entre novamente.' }, { status: 401 });
  const { user, db } = auth;

  const { eventId } = await params;
  if (!isUuid(eventId)) return NextResponse.json({ error: 'Evento inválido.' }, { status: 400 });

  const tenant = await getAdminTenant(db, user);
  if (!tenant) return NextResponse.json({ error: 'Só o dono ou um administrador pode gerar este PDF.' }, { status: 403 });

  try {
    const [evRes, payRes, expRes] = await Promise.all([
      db.from('events')
        .select('id, name, date, start_time, end_time, address, guest_count, status, agreed_value, client:clients(name)')
        .eq('id', eventId).eq('tenant_id', tenant.id).maybeSingle(),
      db.from('event_payments').select('amount, payment_date, method, status, notes').eq('event_id', eventId).order('payment_date'),
      db.from('finance_transactions')
        .select('description, amount, date, status, paid_by, category')
        .eq('event_id', eventId).eq('tenant_id', tenant.id).eq('type', 'payable').order('date'),
    ]);
    if (evRes.error) throw evRes.error;
    if (payRes.error) throw payRes.error;
    if (expRes.error) throw expRes.error;
    const ev = evRes.data as any;
    if (!ev) return NextResponse.json({ error: 'Evento não encontrado.' }, { status: 404 });

    const payments = ((payRes.data as any[]) || []).map((p) => ({
      date: p.payment_date,
      method: p.method || 'Outro',
      status: p.status || 'Recebido',
      notes: (p.notes || '').trim(),
      amount: Number(p.amount || 0),
    }));
    const received = round(payments.filter((p) => p.status === 'Recebido').reduce((a, p) => a + p.amount, 0));
    const forecast = round(payments.filter((p) => p.status !== 'Recebido').reduce((a, p) => a + p.amount, 0));

    const expenses = ((expRes.data as any[]) || []).map((t) => ({
      description: (t.description || 'Sem descrição').trim(),
      date: t.date,
      amount: Number(t.amount || 0),
      category: t.category || null,
      paidBy: (t.paid_by || '').trim(),
      settled: !isPending(t.status),
    }));
    const cash = expenses.filter((e) => !e.paidBy);
    const byPerson = new Map<string, typeof expenses>();
    expenses.filter((e) => e.paidBy).forEach((e) => byPerson.set(e.paidBy, [...(byPerson.get(e.paidBy) || []), e]));
    const personal = [...byPerson.entries()]
      .map(([person, items]) => ({
        person,
        items,
        total: round(items.reduce((a, i) => a + i.amount, 0)),
        pending: round(items.filter((i) => !i.settled).reduce((a, i) => a + i.amount, 0)),
      }))
      .sort((a, b) => b.total - a.total);

    const agreed = Number(ev.agreed_value || 0);
    const cashTotal = round(cash.reduce((a, i) => a + i.amount, 0));
    const personalTotal = round(personal.reduce((a, p) => a + p.total, 0));
    const totalExpenses = round(cashTotal + personalTotal);
    const profit = round(agreed - totalExpenses);

    const summary: EventSummary = {
      brandName: tenant.name || 'Buffet',
      brandColor: tenant.primary_color,
      generatedAt: new Date(),
      event: {
        name: ev.name || 'Evento',
        date: ev.date || null,
        time: [hhmm(ev.start_time), hhmm(ev.end_time)].filter(Boolean).join(' às '),
        client: ev.client?.name || '-',
        guests: Number(ev.guest_count || 0),
        status: ev.status || '-',
        address: (ev.address || '').trim(),
      },
      agreed,
      payments,
      received,
      forecast,
      cashExpenses: cash,
      cashTotal,
      personal,
      personalTotal,
      totalExpenses,
      profit,
      profitShare: round(profit / 2),
    };
    const pdf = await buildEventSummaryPdf(summary);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="resumo-evento-${eventId.slice(0, 8)}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    console.error('event summary pdf', e);
    return NextResponse.json({ error: 'Erro ao gerar PDF.' }, { status: 500 });
  }
}
