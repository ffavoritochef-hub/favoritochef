import { safeColor } from '@/lib/tenant';

const DARK = '#0F172A';
const MUTED = '#64748B';
const LINE = '#E2E8F0';
const SOFT = '#F1F5F9';
const GREEN = '#15803D';
const RED = '#B91C1C';
const AMBER = '#B45309';

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dateBR = (d: string | null | undefined) =>
  d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-';

type Item = { description: string; date: string; amount: number; category?: string | null };

export type EventSummary = {
  brandName: string;
  brandColor?: string | null;
  generatedAt: Date;
  event: {
    name: string;
    date: string | null;
    time: string;
    client: string;
    guests: number;
    status: string;
    address: string;
  };
  agreed: number;
  payments: { date: string; method: string; status: string; notes: string; amount: number }[];
  received: number;
  forecast: number;
  cashExpenses: Item[];
  cashTotal: number;
  personal: { person: string; items: (Item & { settled: boolean })[]; total: number; pending: number }[];
  personalTotal: number;
  totalExpenses: number;
  profit: number;
  profitShare: number;
};

/** PDF A4 com o resumo financeiro completo de um evento, separado por seções. */
export async function buildEventSummaryPdf(s: EventSummary): Promise<Buffer> {
  const BRAND = safeColor(s.brandColor);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const PDFKit = require('pdfkit');
  const PDFDocument = PDFKit.default || PDFKit;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4', bufferPages: true, info: { Title: `Resumo do evento - ${s.event.name}` } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width;
    const L = 48;
    const R = W - 48;
    const CW = R - L;
    const AMT_W = 110;

    const ensure = (h: number) => {
      if (doc.y + h > doc.page.height - 70) doc.addPage();
    };
    const rule = () => {
      doc.moveTo(L, doc.y).lineTo(R, doc.y).lineWidth(1).strokeColor(LINE).stroke();
      doc.moveDown(0.35);
    };
    const row = (
      label: string,
      value: string,
      o: { bold?: boolean; color?: string; size?: number; indent?: number; labelColor?: string } = {},
    ) => {
      ensure(18);
      const y = doc.y;
      const size = o.size ?? 10;
      const ind = o.indent ?? 0;
      doc.font(o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(o.labelColor ?? DARK)
        .text(label, L + ind, y, { width: CW - AMT_W - ind - 8 });
      const after = doc.y;
      doc.font(o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(o.color ?? DARK)
        .text(value, R - AMT_W, y, { width: AMT_W, align: 'right' });
      doc.y = Math.max(after, doc.y) + 3;
    };
    let sectionNo = 0;
    const section = (title: string) => {
      ensure(70);
      sectionNo += 1;
      doc.moveDown(0.9);
      const y = doc.y;
      doc.roundedRect(L, y, CW, 22, 5).fill(BRAND);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(10.5)
        .text(`${sectionNo}. ${title.toUpperCase()}`, L + 10, y + 6.5, { width: CW - 20, characterSpacing: 0.6 });
      doc.y = y + 30;
    };
    const empty = (msg: string) => {
      doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(9.5).text(msg, L + 6, doc.y);
      doc.moveDown(0.4);
    };
    const itemLabel = (it: Item) => `${dateBR(it.date)}  ·  ${it.description}${it.category ? `  (${it.category})` : ''}`;

    // ---------- Cabeçalho ----------
    doc.rect(0, 0, W, 96).fill(BRAND);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20).text('Resumo do Evento', L, 30, { width: CW });
    doc.font('Helvetica').fontSize(11).text(s.brandName, L, 58, { width: CW - 150, lineBreak: false, ellipsis: true });
    doc.fontSize(9).text(
      `Gerado em ${s.generatedAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}`,
      L, 60, { width: CW, align: 'right' },
    );
    doc.y = 114;

    doc.fillColor(DARK).font('Helvetica-Bold').fontSize(16).text(s.event.name, L, doc.y, { width: CW });
    doc.moveDown(0.4);
    const boxTop = doc.y;
    doc.roundedRect(L, boxTop, CW, 84, 8).fill(SOFT);
    const info = (x: number, y: number, label: string, value: string, w: number) => {
      doc.fillColor(MUTED).font('Helvetica').fontSize(7.5).text(label.toUpperCase(), x, y, { width: w });
      doc.fillColor(DARK).font('Helvetica-Bold').fontSize(9.5).text(value || '-', x, y + 10, { width: w, height: 24, ellipsis: true });
    };
    const cw = (CW - 28) / 3;
    info(L + 14, boxTop + 12, 'Cliente', s.event.client, cw);
    info(L + 14 + cw, boxTop + 12, 'Data e horário', `${dateBR(s.event.date)}${s.event.time ? ' · ' + s.event.time : ''}`, cw);
    info(L + 14 + cw * 2, boxTop + 12, 'Situação', s.event.status, cw);
    info(L + 14, boxTop + 48, 'Convidados', s.event.guests ? String(s.event.guests) : '-', cw);
    info(L + 14 + cw, boxTop + 48, 'Local', s.event.address, cw * 2);
    doc.y = boxTop + 96;

    // ---------- Resumo ----------
    const sTop = doc.y;
    const cards: [string, string, string][] = [
      ['Valor fechado', brl(s.agreed), BRAND],
      ['Despesas', brl(s.totalExpenses), RED],
      [s.profit >= 0 ? 'Lucro' : 'Prejuízo', brl(s.profit), s.profit >= 0 ? GREEN : RED],
      ['Lucro ÷ 2', brl(s.profitShare), s.profitShare >= 0 ? GREEN : RED],
    ];
    const gw = (CW - 3 * 8) / 4;
    cards.forEach(([label, value, color], i) => {
      const x = L + i * (gw + 8);
      doc.roundedRect(x, sTop, gw, 58, 8).lineWidth(1).strokeColor(LINE).stroke();
      doc.fillColor(MUTED).font('Helvetica').fontSize(7.5).text(label.toUpperCase(), x + 10, sTop + 12, { width: gw - 20 });
      doc.fillColor(color).font('Helvetica-Bold').fontSize(12.5).text(value, x + 10, sTop + 28, { width: gw - 20 });
    });
    doc.y = sTop + 66;

    // ---------- 1. Recebimentos ----------
    section('Recebimentos do cliente');
    if (s.payments.length === 0) empty('Nenhum pagamento do cliente registrado.');
    s.payments.forEach((p) => {
      const tag = p.status === 'Recebido' ? '' : `  [${p.status}]`;
      row(`${dateBR(p.date)}  ·  ${p.method}${p.notes ? '  ·  ' + p.notes : ''}${tag}`, brl(p.amount), {
        size: 9.5, indent: 6, color: p.status === 'Recebido' ? DARK : AMBER,
      });
    });
    rule();
    row('Total recebido', brl(s.received), { bold: true, color: GREEN });
    if (s.forecast > 0) row('Previsto (ainda não recebido)', brl(s.forecast), { size: 9.5, color: AMBER });
    const missing = Math.round((s.agreed - s.received) * 100) / 100;
    row(missing > 0 ? 'Falta receber do cliente' : 'Saldo com o cliente', brl(missing), { bold: true, color: missing > 0 ? RED : GREEN });

    // ---------- 2. Despesas do caixa ----------
    section('Despesas pagas pelo caixa do buffet');
    if (s.cashExpenses.length === 0) empty('Nenhuma despesa paga pelo caixa.');
    s.cashExpenses.forEach((it) => row(itemLabel(it), brl(it.amount), { size: 9.5, indent: 6 }));
    rule();
    row('Subtotal caixa', brl(s.cashTotal), { bold: true });

    // ---------- 3. Despesas do próprio bolso ----------
    section('Despesas pagas do próprio bolso');
    if (s.personal.length === 0) empty('Ninguém pagou despesas do próprio bolso neste evento.');
    s.personal.forEach((p) => {
      ensure(50);
      doc.fillColor(DARK).font('Helvetica-Bold').fontSize(10.5).text(p.person, L + 2, doc.y);
      doc.moveDown(0.2);
      p.items.forEach((it) =>
        row(`${itemLabel(it)}  ${it.settled ? '[reembolsado]' : '[a reembolsar]'}`, brl(it.amount), {
          size: 9.5, indent: 10, color: it.settled ? DARK : AMBER,
        }),
      );
      row(`Subtotal ${p.person}`, brl(p.total), { bold: true, indent: 10, size: 9.5 });
      if (p.pending > 0) row(`Ainda a reembolsar para ${p.person}`, brl(p.pending), { indent: 10, size: 9.5, color: AMBER, bold: true });
      doc.moveDown(0.3);
    });
    rule();
    row('Subtotal próprio bolso', brl(s.personalTotal), { bold: true });

    // ---------- 4. Resultado ----------
    section('Resultado do evento');
    row('Valor fechado do evento', brl(s.agreed));
    row('(-) Despesas pagas pelo caixa', `- ${brl(s.cashTotal)}`, { color: RED });
    row('(-) Despesas pagas do próprio bolso', `- ${brl(s.personalTotal)}`, { color: RED });
    rule();
    row(s.profit >= 0 ? '(=) Lucro do evento' : '(=) Prejuízo do evento', brl(s.profit), {
      bold: true, size: 12, color: s.profit >= 0 ? GREEN : RED,
    });
    if (s.agreed > 0) {
      row('Margem sobre o valor fechado', `${((s.profit / s.agreed) * 100).toFixed(1).replace('.', ',')}%`, { size: 9.5, labelColor: MUTED, color: MUTED });
    }

    // ---------- 5. Divisão ----------
    section('Divisão do lucro');
    row('Parte 1 (50%)', brl(s.profitShare), { bold: true, color: s.profitShare >= 0 ? GREEN : RED });
    row('Parte 2 (50%)', brl(s.profitShare), { bold: true, color: s.profitShare >= 0 ? GREEN : RED });
    const owed = s.personal.filter((p) => p.pending > 0);
    if (owed.length > 0) {
      doc.moveDown(0.5);
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('ACERTO POR PESSOA (REEMBOLSO PENDENTE + METADE DO LUCRO)', L, doc.y, { characterSpacing: 0.4 });
      doc.moveDown(0.3);
      owed.forEach((p) => {
        ensure(60);
        row(`${p.person}: reembolso pendente`, brl(p.pending), { size: 9.5, indent: 6 });
        row(`${p.person}: + metade do lucro`, brl(s.profitShare), { size: 9.5, indent: 6, color: s.profitShare >= 0 ? GREEN : RED });
        row(`Total para ${p.person}`, brl(p.pending + s.profitShare), { bold: true, indent: 6, color: BRAND });
        doc.moveDown(0.3);
      });
    }

    doc.moveDown(0.8);
    doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(
      'Lucro = valor fechado do evento menos todas as despesas lançadas no evento (caixa + próprio bolso). Reembolso pendente = despesas pagas do próprio bolso ainda não devolvidas.',
      L, doc.y, { width: CW },
    );

    // Rodapé
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(
        `${s.brandName}  ·  ${s.event.name}  ·  página ${i + 1} de ${range.count}`,
        L, doc.page.height - 40, { width: CW, align: 'center', lineBreak: false },
      );
    }
    doc.end();
  });
}
