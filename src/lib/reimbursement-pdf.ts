import { safeColor } from '@/lib/tenant';

const DARK = '#0F172A';
const MUTED = '#64748B';
const LINE = '#E2E8F0';
const SOFT = '#F1F5F9';
const GREEN = '#15803D';
const RED = '#B91C1C';

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dateBR = (d: string | null | undefined) =>
  d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-';

export type ReimbursementStatement = {
  brandName: string;
  brandColor?: string | null;
  person: string;
  generatedAt: Date;
  events: {
    name: string;
    date: string | null;
    agreed: number;
    totalExpenses: number;
    profit: number;
    profitShare: number;
    items: { description: string; date: string; amount: number }[];
    reimburse: number;
  }[];
  /** Reembolsos de despesas que não estão ligadas a nenhum evento. */
  loose: { description: string; date: string; amount: number }[];
  totalReimburse: number;
  totalProfitShare: number;
  total: number;
};

/** PDF A4 com o reembolso + lucro (dividido por 2) de uma pessoa. */
export async function buildReimbursementPdf(s: ReimbursementStatement): Promise<Buffer> {
  const BRAND = safeColor(s.brandColor);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const PDFKit = require('pdfkit');
  const PDFDocument = PDFKit.default || PDFKit;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      margin: 48,
      size: 'A4',
      bufferPages: true,
      info: { Title: `Reembolso e lucro - ${s.person}` },
    });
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
    const row = (label: string, value: string, opts: { bold?: boolean; color?: string; size?: number; indent?: number } = {}) => {
      ensure(18);
      const y = doc.y;
      const size = opts.size ?? 10;
      const x = L + (opts.indent ?? 0);
      doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(DARK)
        .text(label, x, y, { width: CW - AMT_W - (opts.indent ?? 0) - 8 });
      const after = doc.y;
      doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(opts.color ?? DARK)
        .text(value, R - AMT_W, y, { width: AMT_W, align: 'right' });
      doc.y = Math.max(after, doc.y) + 3;
    };
    const rule = () => {
      doc.moveTo(L, doc.y).lineTo(R, doc.y).lineWidth(1).strokeColor(LINE).stroke();
      doc.moveDown(0.4);
    };

    // Cabeçalho
    doc.rect(0, 0, W, 96).fill(BRAND);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20).text('Reembolso + Lucro', L, 30, { width: CW });
    doc.font('Helvetica').fontSize(11).text(s.brandName, L, 58, { width: CW - 150, lineBreak: false, ellipsis: true });
    doc.fontSize(9).text(
      `Gerado em ${s.generatedAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}`,
      L, 60, { width: CW, align: 'right' },
    );
    doc.y = 116;

    doc.fillColor(MUTED).font('Helvetica').fontSize(9).text('Para', L, doc.y);
    doc.fillColor(DARK).font('Helvetica-Bold').fontSize(16).text(s.person, L, doc.y + 2);
    doc.moveDown(0.6);

    // Resumo
    const boxTop = doc.y;
    doc.roundedRect(L, boxTop, CW, 70, 8).fill(SOFT);
    const col = (i: number, label: string, value: string, color = DARK) => {
      const w = CW / 3;
      const x = L + i * w + 14;
      doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(label.toUpperCase(), x, boxTop + 14, { width: w - 20 });
      doc.fillColor(color).font('Helvetica-Bold').fontSize(14).text(value, x, boxTop + 32, { width: w - 20 });
    };
    col(0, 'Reembolso', brl(s.totalReimburse));
    col(1, 'Lucro (dividido por 2)', brl(s.totalProfitShare), s.totalProfitShare >= 0 ? GREEN : RED);
    col(2, 'Total a receber', brl(s.total), BRAND);
    doc.y = boxTop + 86;

    // Por evento
    for (const ev of s.events) {
      ensure(110);
      doc.moveDown(0.4);
      doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(12).text(ev.name, L, doc.y, { width: CW });
      doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(`Data do evento: ${dateBR(ev.date)}`, L, doc.y + 1);
      doc.moveDown(0.5);
      rule();
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('DESPESAS PAGAS DO PRÓPRIO BOLSO', L, doc.y, { characterSpacing: 0.5 });
      doc.moveDown(0.3);
      for (const it of ev.items) row(`${dateBR(it.date)}  ·  ${it.description}`, brl(it.amount), { size: 9.5, indent: 6 });
      rule();
      row('Reembolso deste evento', brl(ev.reimburse), { bold: true });
      doc.moveDown(0.2);
      row(`Valor fechado do evento`, brl(ev.agreed), { size: 9, indent: 6, color: MUTED });
      row(`Despesas totais do evento`, `- ${brl(ev.totalExpenses)}`, { size: 9, indent: 6, color: MUTED });
      row(
        `${ev.profit >= 0 ? 'Lucro' : 'Prejuízo'} do evento: ${brl(ev.profit)}  ÷ 2`,
        brl(ev.profitShare),
        { bold: true, color: ev.profitShare >= 0 ? GREEN : RED },
      );
      row(`Subtotal ${ev.name}`, brl(ev.reimburse + ev.profitShare), { bold: true });
      doc.moveDown(0.6);
    }

    if (s.loose.length > 0) {
      ensure(80);
      doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(12).text('Despesas sem evento', L, doc.y, { width: CW });
      doc.moveDown(0.4);
      rule();
      for (const it of s.loose) row(`${dateBR(it.date)}  ·  ${it.description}`, brl(it.amount), { size: 9.5, indent: 6 });
      rule();
      row('Reembolso sem evento', brl(s.loose.reduce((a, b) => a + b.amount, 0)), { bold: true });
      doc.moveDown(0.6);
    }

    // Total final
    ensure(90);
    doc.moveDown(0.4);
    const tTop = doc.y;
    doc.roundedRect(L, tTop, CW, 74, 8).lineWidth(1.5).strokeColor(BRAND).stroke();
    doc.y = tTop + 12;
    const inner = (label: string, value: string, bold = false, color = DARK) => {
      const y = doc.y;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 13 : 10).fillColor(DARK).text(label, L + 14, y, { width: CW - 160 });
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 13 : 10).fillColor(color).text(value, R - 154, y, { width: 140, align: 'right' });
      doc.y = y + (bold ? 20 : 16);
    };
    inner('Reembolso', brl(s.totalReimburse));
    inner('+ Lucro (dividido por 2)', brl(s.totalProfitShare), false, s.totalProfitShare >= 0 ? GREEN : RED);
    inner(`Total a receber - ${s.person}`, brl(s.total), true, BRAND);
    doc.y = tTop + 86;

    doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(
      'Lucro estimado = valor fechado do evento menos todas as despesas lançadas no evento. Reembolso = despesas pagas do próprio bolso ainda não devolvidas.',
      L, doc.y, { width: CW },
    );

    // Rodapé com paginação
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0; // evita criar página nova ao escrever no rodapé
      doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(
        `${s.brandName}  ·  página ${i + 1} de ${range.count}`,
        L, doc.page.height - 40, { width: CW, align: 'center', lineBreak: false },
      );
    }
    doc.end();
  });
}
