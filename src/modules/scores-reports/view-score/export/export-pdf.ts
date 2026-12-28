import PDFDocument from 'pdfkit';
import {
  ExportDocument,
  ExportOrientation,
  PdfCell,
  PdfTable,
  thaiLongDate,
  thaiTime,
  Tone,
} from './export-document';

// ฟอนต์ Sarabun (OFL) จาก npm — อ่านไฟล์ .ttf จาก node_modules ตรง ๆ ไม่ต้อง copy asset ตอน build
const FONT_FILES = {
  regular:
    require.resolve('@expo-google-fonts/sarabun/400Regular/Sarabun_400Regular.ttf'),
  bold: require.resolve('@expo-google-fonts/sarabun/700Bold/Sarabun_700Bold.ttf'),
};
type FontName = keyof typeof FONT_FILES;

// ม่วงแบรนด์ สีเดียวกับตรา PEAK
const PRIMARY = '#6D28D9';
const INK = '#111827';
const MUTED = '#4B5563';
const LINE = '#D1D5DB';
const HEADER_FILL = '#F3F0FA';
const TONE: Record<Tone, string> = {
  success: '#15803D',
  danger: '#B91C1C',
  info: '#1D4ED8',
  warning: '#B45309',
};

const MARGIN = 40;
const FOOTER_HEIGHT = 24;
const PAD_X = 5;
const PAD_Y = 4.5;
/** ระยะบรรทัดเทียบกับขนาดตัวอักษร — เผื่อวรรณยุกต์และสระล่างของภาษาไทย */
const LEADING = 1.42;
const BODY = 9;
const SUB = 7.5;

const words = new Intl.Segmenter('th', { granularity: 'word' });
const graphemes = new Intl.Segmenter('th', { granularity: 'grapheme' });

/** คำที่ตัดบรรทัดได้ — เครื่องหมายปิดติดคำหน้า เครื่องหมายเปิดติดคำหลัง */
function piecesOf(text: string): string[] {
  const pieces: string[] = [];
  for (const { segment } of words.segment(text)) {
    const last = pieces.length - 1;
    if (
      last >= 0 &&
      (/^[)\]}.,:;%!?/”"ๆฯ-]+$/.test(segment) ||
        /([([{“/]|\d:)$/.test(pieces[last]))
    )
      pieces[last] += segment;
    else pieces.push(segment);
  }
  return pieces;
}

class ReportWriter {
  private readonly pdf: PDFKit.PDFDocument;
  private readonly widthOf = new Map<string, number>();
  private y = MARGIN;

  constructor(
    private readonly doc: ExportDocument,
    orientation: ExportOrientation,
  ) {
    this.pdf = new PDFDocument({
      size: 'A4',
      layout: orientation,
      margin: 0,
      bufferPages: true,
      info: {
        Title: doc.title,
        Author: doc.exportedBy,
        Creator: 'PEAK',
      },
    });
    for (const [name, file] of Object.entries(FONT_FILES))
      this.pdf.registerFont(name, file);
  }

  async render(signatures: boolean): Promise<Buffer> {
    const chunks: Buffer[] = [];
    const done = new Promise<Buffer>((resolve, reject) => {
      this.pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
      this.pdf.on('end', () => resolve(Buffer.concat(chunks)));
      this.pdf.on('error', reject);
    });
    this.letterhead();
    this.infoBlock();
    this.statsBlock();
    for (const table of this.doc.tables) await this.table(table);
    if (signatures) this.signatures();
    this.pageFurniture();
    this.pdf.end();
    return done;
  }

  private get width() {
    return this.pdf.page.width - MARGIN * 2;
  }
  private get bottom() {
    return this.pdf.page.height - MARGIN - FOOTER_HEIGHT;
  }

  // --- ข้อความ -------------------------------------------------------------

  private measure(text: string, font: FontName, size: number): number {
    const key = `${font}|${size}|${text}`;
    let width = this.widthOf.get(key);
    if (width === undefined) {
      width = this.pdf.font(font).fontSize(size).widthOfString(text);
      this.widthOf.set(key, width);
    }
    return width;
  }

  /** ตัดบรรทัดตามคำภาษาไทย คำที่ยาวกว่าช่องตัดตามตัวอักษร */
  private wrap(
    text: string,
    font: FontName,
    size: number,
    max: number,
  ): string[] {
    const lines: string[] = [];
    for (const paragraph of text.replace(/\t/g, ' ').split(/\r?\n/)) {
      let line = '';
      let used = 0;
      for (const piece of piecesOf(paragraph)) {
        const width = this.measure(piece, font, size);
        if (used + this.measure(piece.trimEnd(), font, size) <= max) {
          line += piece;
          used += width;
          continue;
        }
        if (line.trim()) lines.push(line.trimEnd());
        line = piece.trimStart();
        used = this.measure(line, font, size);
        if (used <= max) continue;
        let part = '';
        let partWidth = 0;
        for (const { segment } of graphemes.segment(line)) {
          const w = this.measure(segment, font, size);
          if (part && partWidth + w > max) {
            lines.push(part);
            part = '';
            partWidth = 0;
          }
          part += segment;
          partWidth += w;
        }
        line = part;
        used = partWidth;
      }
      lines.push(line.trimEnd());
    }
    return lines;
  }

  private line(
    text: string,
    x: number,
    y: number,
    options: {
      font?: FontName;
      size?: number;
      color?: string;
      width?: number;
      align?: 'left' | 'center' | 'right';
    } = {},
  ) {
    const { font = 'regular', size = BODY, color = INK, align } = options;
    const width = options.width ?? 0;
    const free =
      align && align !== 'left' ? width - this.measure(text, font, size) : 0;
    this.pdf
      .font(font)
      .fontSize(size)
      .fillColor(color)
      .text(text, x + (align === 'center' ? free / 2 : free), y, {
        lineBreak: false,
      });
  }

  private rule(y: number, color = LINE, weight = 0.5) {
    this.pdf
      .moveTo(MARGIN, y)
      .lineTo(MARGIN + this.width, y)
      .lineWidth(weight)
      .strokeColor(color)
      .stroke();
  }

  // --- หน้าแรก --------------------------------------------------------------

  /** ตรา PEAK (รูปเดียวกับ PEAK-icon.png วาดเป็นเวกเตอร์) */
  private logo(x: number, y: number, size: number) {
    const u = size / 100;
    const p = (px: number, py: number): [number, number] => [
      x + px * u,
      y + py * u,
    ];
    this.pdf.roundedRect(x, y, size, size, 24 * u).fill(PRIMARY);
    this.pdf
      .polygon(
        p(50, 31),
        p(71, 69),
        p(58.8, 69),
        p(50, 52.5),
        p(41.2, 69),
        p(29, 69),
      )
      .fill('#FFFFFF');
    this.pdf.circle(...p(50, 40), 5.6 * u).fill('#A78BFA');
  }

  private letterhead() {
    const { doc } = this;
    this.logo(MARGIN, MARGIN - 6, 36);
    this.line('PEAK', MARGIN + 46, MARGIN - 7, {
      font: 'bold',
      size: 14,
      color: PRIMARY,
    });
    this.line('Project Evaluation & Assessment Kit', MARGIN + 46, MARGIN + 13, {
      size: BODY,
      color: MUTED,
    });
    const right = { width: this.width, align: 'right', color: MUTED } as const;
    this.line(
      `วันที่ออกเอกสาร ${thaiLongDate(doc.exportedAt)} เวลา ${thaiTime(doc.exportedAt)} น.`,
      MARGIN,
      MARGIN - 2,
      right,
    );
    this.line(`ผู้ออกเอกสาร ${doc.exportedBy}`, MARGIN, MARGIN + 13, right);
    this.rule(MARGIN + 38, PRIMARY, 1.5);
    this.rule(MARGIN + 41, PRIMARY, 0.5);

    this.y = MARGIN + 54;
    this.line(doc.title, MARGIN, this.y, {
      font: 'bold',
      size: 17,
      width: this.width,
      align: 'center',
    });
    this.y += 26;
    for (const text of this.wrap(doc.subtitle, 'regular', 11, this.width)) {
      this.line(text, MARGIN, this.y, {
        size: 11,
        color: MUTED,
        width: this.width,
        align: 'center',
      });
      this.y += 11 * LEADING;
    }
    this.y += 8;
  }

  /** ขอบเขตข้อมูล สองคอลัมน์ */
  private infoBlock() {
    const { info } = this.doc;
    const column = this.width / 2;
    const label = 108;
    for (let i = 0; i < info.length; i += 2) {
      const pair = info
        .slice(i, i + 2)
        .map(
          ([name, value]) =>
            [
              name,
              this.wrap(value, 'regular', BODY, column - label - 12),
            ] as const,
        );
      pair.forEach(([name, lines], c) => {
        const x = MARGIN + c * column;
        this.line(name, x, this.y, { font: 'bold' });
        lines.forEach((text, n) =>
          this.line(text, x + label, this.y + n * BODY * LEADING),
        );
      });
      this.y +=
        Math.max(...pair.map(([, lines]) => lines.length)) * BODY * LEADING + 3;
    }
    this.y += 7;
  }

  /** แถบตัวเลขสรุป */
  private statsBlock() {
    const { stats } = this.doc;
    if (!stats.length) return;
    const height = 42;
    const cell = this.width / stats.length;
    this.pdf
      .rect(MARGIN, this.y, this.width, height)
      .lineWidth(0.75)
      .strokeColor(LINE)
      .stroke();
    stats.forEach(([label, value], i) => {
      const x = MARGIN + i * cell;
      if (i)
        this.pdf
          .moveTo(x, this.y + 8)
          .lineTo(x, this.y + height - 8)
          .lineWidth(0.5)
          .strokeColor(LINE)
          .stroke();
      this.line(label, x, this.y + 5, {
        size: 8.5,
        color: MUTED,
        width: cell,
        align: 'center',
      });
      this.line(value, x, this.y + 18, {
        font: 'bold',
        size: 13,
        color: PRIMARY,
        width: cell,
        align: 'center',
      });
    });
    this.y += height + 14;
  }

  // --- ตาราง ----------------------------------------------------------------

  private nextPage() {
    this.pdf.addPage();
    this.y = MARGIN + 18; // หัวกระดาษของหน้าถัดไปใส่ใน pageFurniture
  }

  private async table(table: PdfTable) {
    const total = table.columns.reduce((sum, c) => sum + c.weight, 0);
    const widths = table.columns.map((c) => (c.weight / total) * this.width);
    const headers = table.columns.map((c, i) =>
      this.wrap(c.header, 'bold', BODY, widths[i] - PAD_X * 2),
    );
    const headerLines = Math.max(...headers.map((lines) => lines.length));
    const headerHeight = headerLines * BODY * LEADING + PAD_Y * 2;

    const drawHeader = () => {
      this.pdf.rect(MARGIN, this.y, this.width, headerHeight).fill(HEADER_FILL);
      this.rule(this.y, PRIMARY, 1);
      this.rule(this.y + headerHeight, PRIMARY, 0.75);
      let x = MARGIN;
      headers.forEach((lines, i) => {
        const top =
          this.y + PAD_Y + ((headerLines - lines.length) * BODY * LEADING) / 2;
        lines.forEach((text, n) =>
          this.line(text, x + PAD_X, top + n * BODY * LEADING, {
            font: 'bold',
            color: PRIMARY,
            width: widths[i] - PAD_X * 2,
            align: table.columns[i].align ?? 'left',
          }),
        );
        x += widths[i];
      });
      this.y += headerHeight;
    };
    const ensure = (height: number) => {
      if (this.y + height <= this.bottom) return;
      this.nextPage();
      drawHeader();
    };

    // หัวข้อ + หัวตาราง + อย่างน้อยสองแถว อยู่หน้าเดียวกัน
    const title = this.wrap(table.title, 'bold', 11, this.width);
    const titleHeight = title.length * 11 * LEADING + 4;
    if (this.y + titleHeight + headerHeight + 60 > this.bottom) this.nextPage();
    title.forEach((text, n) =>
      this.line(text, MARGIN, this.y + n * 11 * LEADING, {
        font: 'bold',
        size: 11,
      }),
    );
    this.y += titleHeight;
    drawHeader();

    if (!table.rows.length) {
      this.line('ไม่มีข้อมูล', MARGIN, this.y + 10, {
        color: MUTED,
        width: this.width,
        align: 'center',
      });
      this.y += 34;
      this.rule(this.y);
    }

    for (const [index, row] of table.rows.entries()) {
      // คืนคิวให้ request อื่นเป็นระยะ — ไฟล์ใหญ่ใช้เวลาหลายวินาที
      if (index % 25 === 24) await new Promise((r) => setImmediate(r));
      const cells = row.cells.map((cell, i) =>
        this.cellLines(cell, widths[i] - PAD_X * 2),
      );
      const height =
        Math.max(
          ...cells.map(
            ({ main, sub }) =>
              (main.length * BODY + sub.length * SUB) * LEADING,
          ),
        ) +
        PAD_Y * 2;
      ensure(height + (row.note ? SUB * LEADING * 2 + 4 : 0));
      let x = MARGIN;
      cells.forEach(({ main, sub, font }, i) => {
        const cell = row.cells[i];
        const at = {
          width: widths[i] - PAD_X * 2,
          align: table.columns[i].align ?? 'left',
        } as const;
        let y = this.y + PAD_Y;
        for (const text of main) {
          this.line(text, x + PAD_X, y, {
            ...at,
            font,
            color: cell.tone ? TONE[cell.tone] : INK,
          });
          y += BODY * LEADING;
        }
        for (const text of sub) {
          this.line(text, x + PAD_X, y, { ...at, size: SUB, color: MUTED });
          y += SUB * LEADING;
        }
        x += widths[i];
      });
      this.y += height;

      if (row.note) {
        const indent = widths[0] + PAD_X;
        const max = this.width - indent - PAD_X;
        this.line('คำตอบรายข้อ', MARGIN + indent, this.y - 1, {
          font: 'bold',
          size: SUB,
          color: PRIMARY,
        });
        this.y += SUB * LEADING;
        for (const text of this.wrap(row.note, 'regular', SUB, max)) {
          ensure(SUB * LEADING);
          this.line(text, MARGIN + indent, this.y, { size: SUB, color: MUTED });
          this.y += SUB * LEADING;
        }
        this.y += 4;
      }
      this.rule(this.y);
    }
    this.rule(this.y, PRIMARY, 0.75);
    this.y += 20;
  }

  private cellLines(cell: PdfCell, max: number) {
    const font: FontName = cell.bold || cell.tone ? 'bold' : 'regular';
    return {
      font,
      main: this.wrap(cell.text || '-', font, BODY, max),
      sub: cell.sub ? this.wrap(cell.sub, 'regular', SUB, max) : [],
    };
  }

  // --- ท้ายเอกสาร -------------------------------------------------------------

  private signatures() {
    const height = 98;
    if (this.y + 12 + height > this.bottom) this.nextPage();
    this.y += 16;
    const signers = this.doc.signers ?? ['ผู้จัดทำรายงาน', 'ผู้ตรวจสอบ'];
    const cell = this.width / signers.length;
    signers.forEach((role, i) => {
      const x = MARGIN + i * cell;
      const at = { width: cell, align: 'center', size: 10 } as const;
      [
        `ลงชื่อ ${'.'.repeat(52)}`,
        `( ${'.'.repeat(52)} )`,
        `ตำแหน่ง ${'.'.repeat(48)}`,
        'วันที่ ........ / ........ / ............',
      ].forEach((text, n) => this.line(text, x, this.y + n * 20, at));
      this.line(role, x, this.y + 80, { ...at, font: 'bold' });
    });
    this.y += height;
  }

  /** หัวกระดาษหน้า 2 เป็นต้นไป และเลขหน้า — ใส่หลังรู้จำนวนหน้าทั้งหมด */
  private pageFurniture() {
    const { count } = this.pdf.bufferedPageRange();
    for (let page = 0; page < count; page += 1) {
      this.pdf.switchToPage(page);
      if (page > 0) {
        this.line(this.doc.title, MARGIN, MARGIN - 10, {
          size: 8,
          color: MUTED,
        });
        this.line(
          `วันที่ออกเอกสาร ${thaiLongDate(this.doc.exportedAt)}`,
          MARGIN,
          MARGIN - 10,
          { size: 8, color: MUTED, width: this.width, align: 'right' },
        );
        this.rule(MARGIN + 5);
      }
      const y = this.pdf.page.height - MARGIN - 8;
      this.rule(y - 5);
      this.line('เอกสารนี้จัดทำโดยระบบ PEAK', MARGIN, y, {
        size: 8,
        color: MUTED,
      });
      this.line(`หน้า ${page + 1} จาก ${count}`, MARGIN, y, {
        size: 8,
        color: MUTED,
        width: this.width,
        align: 'right',
      });
    }
  }
}

/** ไฟล์ PDF ขนาด A4 ของรายงาน */
export function renderPdf(
  doc: ExportDocument,
  options: { orientation: ExportOrientation; signatures: boolean },
): Promise<Buffer> {
  return new ReportWriter(doc, options.orientation).render(options.signatures);
}
