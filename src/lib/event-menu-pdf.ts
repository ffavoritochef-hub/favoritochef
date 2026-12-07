import { safeColor } from '@/lib/tenant';
import type { MenuCategory } from '@/lib/event-menu';

const DARK = '#0F172A';
const MUTED = '#64748B';
const LINE = '#E2E8F0';
const SOFT = '#F1F5F9';

const dateBR = (d: string | null | undefined) =>
  d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-';

export type EventMenuProposal = {
  brandName: string;
  brandColor?: string | null;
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
      doc.font('Helvetica').fontSize(8.5)
        .text(`${count} ${count === 1 ? 'item' : 'itens'}`, R - 90, y + 7.5, { width: 80, align: 'right' });
      doc.y = y + 32;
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
    doc.rect(0, 0, W, 96).fill(BRAND);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20).text('Proposta de Cardápio', L, 30, { width: CW });
    doc.font('Helvetica').fontSize(11).text(p.brandName, L, 58, { width: CW - 150, lineBreak: false, ellipsis: true });
    doc.fontSize(9).text(
      `Gerado em ${p.generatedAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}`,
      L, 60, { width: CW, align: 'right' },
    );
    doc.y = 114;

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
    info(L + 14 + cw, boxTop + 48, 'Local', p.event.address, cw * 2);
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
