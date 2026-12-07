import { safeColor } from '@/lib/tenant';
import type { MenuCategory } from '@/lib/event-menu';

const DARK = '#0F172A';
const MUTED = '#64748B';
const LINE = '#E2E8F0';
const SOFT = '#F1F5F9';
const GREEN = '#15803D';

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (n: number) => `${Number(n.toFixed(2)).toString().replace('.', ',')}%`;

const dateBR = (d: string | null | undefined) =>
  d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-';

export type EventMenuProposal = {
  brandName: string;
  brandColor?: string | null;
  /** CNPJ/CPF do buffet (Configurações). */
  brandDocument?: string | null;
  brandPhone?: string | null;
  /** Logo do buffet (PNG/JPG já baixado). */
  logo?: Buffer | null;
  /** Frase/slogan do buffet (Configurações), uma por linha. */
  tagline?: string[];
  generatedAt: Date;
  event: {
    name: string;
    type: string;
    date: string | null;
    time: string;
    client: string;
    guests: number;
    address: string;
  };
  groups: { category: MenuCategory; items: string[] }[];
  /** Ex.: "4 horas" (calculada do horário). Vazio = não mostra. */
  duration: string;
  /** Preço por pessoa com desconto; null = não mostra. */
  pricing: { price: number; discount: number; discountLabel: string; final: number; guests: number; total: number } | null;
  /** Equipe do evento: quantidade e resumo das funções. */
  team: { count: number; roles: string };
  /** 0 = buffet não cobra hora adicional (não aparece). */
  extraHourValue: number;
  /** Valor fechado do evento (0 = não mostra). */
  total: number;
  installments: { description: string; dueDate: string; percent: number | null; amount: number }[];
  notes: string[];
  /** Fotos dos pratos já baixadas (JPG/PNG), com legenda opcional. */
  photos?: { image: Buffer; caption: string }[];
};

/** PDF A4 da proposta de cardápio do evento, no mesmo modelo do resumo, separado por categoria. */
export async function buildEventMenuPdf(p: EventMenuProposal): Promise<Buffer> {
  const BRAND = safeColor(p.brandColor);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const PDFKit = require('pdfkit');
  const PDFDocument = PDFKit.default || PDFKit;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4', bufferPages: true, info: { Title: `Proposta de cardápio - ${p.event.name}` } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width;
    const L = 48;
    const R = W - 48;
    const CW = R - L;

    const ensure = (h: number) => {
      if (doc.y + h > doc.page.height - 70) doc.addPage();
    };
    let sectionNo = 0;
    const section = (title: string, count: number) => {
      ensure(70);
      sectionNo += 1;
      doc.moveDown(0.9);
      const y = doc.y;
      doc.roundedRect(L, y, CW, 22, 5).fill(BRAND);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(10.5)
        .text(`${sectionNo}. ${title.toUpperCase()}`, L + 10, y + 6.5, { width: CW - 90, characterSpacing: 0.6 });
      if (count > 0) {
        doc.font('Helvetica').fontSize(8.5)
          .text(`${count} ${count === 1 ? 'item' : 'itens'}`, R - 90, y + 7.5, { width: 80, align: 'right' });
      }
      doc.y = y + 32;
    };
    const AMT_W = 120;
    const row = (label: string, value: string, o: { bold?: boolean; color?: string; size?: number } = {}) => {
      ensure(18);
      const y = doc.y;
      const size = o.size ?? 10.5;
      const font = o.bold ? 'Helvetica-Bold' : 'Helvetica';
      doc.font(font).fontSize(size).fillColor(DARK).text(label, L + 8, y, { width: CW - AMT_W - 16 });
      const after = doc.y;
      doc.font(font).fontSize(size).fillColor(o.color ?? DARK).text(value, R - AMT_W, y, { width: AMT_W, align: 'right' });
      doc.y = Math.max(after, doc.y) + 4;
    };
    const bullet = (text: string) => {
      ensure(18);
      const y = doc.y;
      doc.circle(L + 10, y + 5.5, 2.2).fill(BRAND);
      doc.fillColor(DARK).font('Helvetica').fontSize(10.5).text(text, L + 20, y, { width: CW - 24 });
      const end = doc.y + 4;
      doc.moveTo(L + 20, end - 1).lineTo(R, end - 1).lineWidth(0.5).strokeColor(LINE).stroke();
      doc.y = end + 2;
    };

    // ---------- Cabeçalho ----------
    const tagline = (p.tagline || []).slice(0, 3);
    const sub = [p.brandDocument ? `CNPJ ${p.brandDocument}` : '', p.brandPhone || ''].filter(Boolean).join('  ·  ');
    const headH = Math.max(p.logo ? 110 : 96, 96 + tagline.length * 12);
    doc.rect(0, 0, W, headH).fill(BRAND);
    let tx = L;
    if (p.logo) {
      try {
        doc.roundedRect(L, 22, 66, 66, 8).fill('#FFFFFF');
        doc.image(p.logo, L + 4, 26, { fit: [58, 58], align: 'center', valign: 'center' });
        tx = L + 82;
      } catch {
        tx = L; // imagem inválida: segue sem logo
      }
    }
    const tw = CW - (tx - L) - 150;
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20).text('Proposta de Cardápio', tx, 30, { width: CW - (tx - L) });
    doc.font('Helvetica').fontSize(11).text(p.brandName, tx, 56, { width: tw, lineBreak: false, ellipsis: true });
    let hy = 72;
    tagline.forEach((t) => {
      doc.font('Helvetica-Oblique').fontSize(9).text(t, tx, hy, { width: tw, lineBreak: false, ellipsis: true });
      hy += 12;
    });
    if (sub) doc.font('Helvetica').fontSize(9).text(sub, tx, hy, { width: tw, lineBreak: false, ellipsis: true });
    doc.fontSize(9).text(
      `Gerado em ${p.generatedAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}`,
      L, 60, { width: CW, align: 'right' },
    );
    doc.y = headH + 18;

    doc.fillColor(DARK).font('Helvetica-Bold').fontSize(16).text(p.event.name, L, doc.y, { width: CW });
    doc.moveDown(0.4);
    const boxTop = doc.y;
    doc.roundedRect(L, boxTop, CW, 84, 8).fill(SOFT);
    const info = (x: number, y: number, label: string, value: string, w: number) => {
      doc.fillColor(MUTED).font('Helvetica').fontSize(7.5).text(label.toUpperCase(), x, y, { width: w });
      doc.fillColor(DARK).font('Helvetica-Bold').fontSize(9.5).text(value || '-', x, y + 10, { width: w, height: 24, ellipsis: true });
    };
    const cw = (CW - 28) / 3;
    info(L + 14, boxTop + 12, 'Cliente', p.event.client, cw);
    info(L + 14 + cw, boxTop + 12, 'Data e horário', `${dateBR(p.event.date)}${p.event.time ? ' · ' + p.event.time : ''}`, cw);
    info(L + 14 + cw * 2, boxTop + 12, 'Tipo de evento', p.event.type, cw);
    info(L + 14, boxTop + 48, 'Convidados', p.event.guests ? String(p.event.guests) : '-', cw);
    info(L + 14 + cw, boxTop + 48, 'Equipe', p.team.count ? `${p.team.count} ${p.team.count === 1 ? 'funcionário' : 'funcionários'}` : '-', cw);
    info(L + 14 + cw * 2, boxTop + 48, 'Local', p.event.address, cw);
    doc.y = boxTop + 96;

    doc.fillColor(MUTED).font('Helvetica').fontSize(10).text(
      'Confira abaixo o que vai compor o buffet do seu evento, separado por etapa de serviço.',
      L, doc.y + 4, { width: CW },
    );

    // ---------- Categorias ----------
    if (p.groups.length === 0) {
      doc.moveDown(1);
      doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(10).text('Nenhum item cadastrado no cardápio.', L, doc.y);
    }
    p.groups.forEach((g) => {
      section(g.category, g.items.length);
      g.items.forEach(bullet);
    });

    // ---------- Equipe e horas adicionais ----------
    if (p.team.count > 0 || p.extraHourValue > 0 || p.event.time) {
      section('Equipe e horário', 0);
      if (p.event.time) row('Horário do evento', p.event.time);
      if (p.duration) row('Duração do evento', p.duration, { bold: true });
      if (p.team.count > 0) {
        row('Equipe de atendimento', `${p.team.count} ${p.team.count === 1 ? 'funcionário' : 'funcionários'}`, { bold: true });
        if (p.team.roles) {
          doc.fillColor(MUTED).font('Helvetica').fontSize(9.5).text(p.team.roles, L + 8, doc.y, { width: CW - 16 });
          doc.moveDown(0.4);
        }
      }
      if (p.extraHourValue > 0) row('Valor da hora adicional', brl(p.extraHourValue), { bold: true, color: BRAND });
    }

    // ---------- Investimento e pagamento ----------
    if (p.total > 0 || p.installments.length > 0 || p.pricing) {
      section('Investimento e forma de pagamento', 0);
      const pr = p.pricing;
      if (pr) {
        row('Preço por pessoa', brl(pr.price));
        if (pr.discount > 0) {
          row(`Desconto por pessoa${pr.discountLabel ? ` (${pr.discountLabel})` : ''}`, `- ${brl(pr.discount)}`, { color: '#B91C1C' });
          row('Preço final por pessoa', brl(pr.final), { bold: true, color: BRAND });
        }
        if (pr.guests > 0) {
          row(`${pr.guests} ${pr.guests === 1 ? 'convidado' : 'convidados'} × ${brl(pr.final)}`, brl(pr.total), { bold: !(p.total > 0) || p.total === pr.total, color: GREEN, size: 11 });
        }
      }
      // valor fechado: se igual ao calculado por pessoa, não repete
      if (p.total > 0 && !(pr && pr.guests > 0 && Math.abs(pr.total - p.total) < 0.01)) {
        row('Valor total do evento', brl(p.total), { bold: true, size: 12, color: GREEN });
      }
      if (p.installments.length > 0) {
        doc.moveDown(0.3);
        p.installments.forEach((i) => {
          const label = `${i.description}${i.percent ? ` (${pct(i.percent)})` : ''}  ·  vencimento ${dateBR(i.dueDate)}`;
          row(label, brl(i.amount), { size: 10 });
        });
      }
    }

    // ---------- Observações ----------
    if (p.notes.length > 0) {
      // poucas frases: leva o bloco inteiro para a próxima página em vez de partir
      if (p.notes.length <= 12) ensure(60 + p.notes.length * 22);
      section('Observações', 0);
      p.notes.forEach(bullet);
    }

    // ---------- Fotos dos pratos ----------
    const photos = p.photos || [];
    if (photos.length > 0) {
      doc.addPage();
      sectionNo += 1;
      const y0 = doc.y;
      doc.roundedRect(L, y0, CW, 22, 5).fill(BRAND);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(10.5)
        .text(`${sectionNo}. FOTOS DOS PRATOS`, L + 10, y0 + 6.5, { width: CW - 20, characterSpacing: 0.6 });
      const gap = 14;
      const cellW = (CW - gap) / 2;
      const imgH = cellW * 0.75;
      const capH = 18;
      const rowH = imgH + capH + gap;
      let y = y0 + 34;
      photos.forEach((ph, i) => {
        const col = i % 2;
        if (col === 0 && i > 0) y += rowH;
        if (col === 0 && y + imgH + capH > doc.page.height - 60) {
          doc.addPage();
          y = doc.y;
        }
        const x = L + col * (cellW + gap);
        doc.roundedRect(x, y, cellW, imgH, 6).fill(SOFT);
        try {
          doc.save();
          doc.roundedRect(x, y, cellW, imgH, 6).clip();
          doc.image(ph.image, x, y, { cover: [cellW, imgH], align: 'center', valign: 'center' });
          doc.restore();
        } catch {
          doc.restore();
        }
        if (ph.caption) {
          doc.fillColor(DARK).font('Helvetica').fontSize(9.5)
            .text(ph.caption, x, y + imgH + 4, { width: cellW, align: 'center', lineBreak: false, ellipsis: true });
        }
      });
    }

    // Rodapé
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(
        `${p.brandName}  ·  ${p.event.name}  ·  página ${i + 1} de ${range.count}`,
        L, doc.page.height - 40, { width: CW, align: 'center', lineBreak: false },
      );
    }
    doc.end();
  });
}
