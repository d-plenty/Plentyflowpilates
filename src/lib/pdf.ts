// A small PDF writer (0.8.0) for the printable class sheet: text in Helvetica, filled circles and
// lines, A4 pages. No library: it only needs the PDF's built-in fonts.

export const A4 = { w: 595.28, h: 841.89 };

// Helvetica's widths (thousandths of a point size) for space to tilde. Bold runs about 7% wider.
const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];

/** Windows-1252 codes for the characters outside Latin-1 that a class sheet is likely to have. */
const CP1252: Record<string, number> = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '•': 0x95, '–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '™': 0x99 };
const SWAP: Record<string, string> = { '▲': '^', '▼': 'v', '→': '>', '←': '<', '✓': 'v', '★': '*', '−': '-', ' ': ' ' };

/** Text as the font's byte codes. Anything the font can't show becomes "?" (emoji are dropped). */
export function toCodes(text: string): number[] {
  const out: number[] = [];
  for (const ch of text.normalize('NFC')) {
    if (SWAP[ch] !== undefined) { out.push(...toCodes(SWAP[ch])); continue; }
    const c = ch;
    const n = c.codePointAt(0)!;
    if (CP1252[c] !== undefined) out.push(CP1252[c]);
    else if ((n >= 32 && n < 127) || (n >= 0xa1 && n <= 0xff)) out.push(n);
    else if (n === 9 || n === 10) out.push(32);
    else if (n >= 0x1f000 || (n >= 0x2600 && n < 0x2800) || n === 0xfe0f || n === 0x200d) continue;
    else out.push(63);
  }
  return out;
}
const widthOf = (code: number) => (code >= 32 && code <= 126 ? HELV[code - 32] : code === 0x95 ? 350 : code === 0x96 ? 556 : code === 0x97 ? 1000 : 556);
/** The width of text in points. */
export function measure(text: string, size: number, bold = false): number {
  return toCodes(text).reduce((n, c) => n + widthOf(c), 0) * size / 1000 * (bold ? 1.07 : 1);
}
/** Text broken into lines no wider than `width`; a word too long for one line is cut. */
export function wrap(text: string, size: number, width: number, bold = false): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next, size, bold) <= width) { line = next; continue; }
      if (line) lines.push(line);
      let w = word;
      while (measure(w, size, bold) > width && w.length > 1) {
        let k = w.length - 1;
        while (k > 1 && measure(w.slice(0, k), size, bold) > width) k--;
        lines.push(w.slice(0, k)); w = w.slice(k);
      }
      line = w;
    }
    lines.push(line);
  }
  return lines;
}

const hex = (c: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(c.trim());
  if (!m) return [0.5, 0.5, 0.5];
  const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
};
const f = (n: number) => (Math.round(n * 100) / 100).toString();

/** Pages drawn top-down: y is measured from the top of the page, as on screen. */
export class Pdf {
  private pages: string[][] = [];
  private ops: string[] = [];
  constructor() { this.addPage(); }
  get pageCount() { return this.pages.length; }
  addPage(): void { this.ops = []; this.pages.push(this.ops); }
  text(x: number, y: number, text: string, size: number, opts: { bold?: boolean; color?: string } = {}): void {
    const codes = toCodes(text);
    if (!codes.length) return;
    const s = codes.map((c) => (c === 40 || c === 41 || c === 92 ? `\\${String.fromCharCode(c)}` : c < 32 || c > 126 ? `\\${c.toString(8).padStart(3, '0')}` : String.fromCharCode(c))).join('');
    const [r, g, b] = hex(opts.color || '#1d2433');
    this.ops.push(`BT ${f(r)} ${f(g)} ${f(b)} rg /${opts.bold ? 'F2' : 'F1'} ${f(size)} Tf ${f(x)} ${f(A4.h - y)} Td (${s}) Tj ET`);
  }
  circle(cx: number, cy: number, r: number, color: string, ring?: string): void {
    const y = A4.h - cy, k = 0.5523 * r;
    const [cr, cg, cb] = hex(color);
    const path = `${f(cx + r)} ${f(y)} m ${f(cx + r)} ${f(y + k)} ${f(cx + k)} ${f(y + r)} ${f(cx)} ${f(y + r)} c ${f(cx - k)} ${f(y + r)} ${f(cx - r)} ${f(y + k)} ${f(cx - r)} ${f(y)} c ${f(cx - r)} ${f(y - k)} ${f(cx - k)} ${f(y - r)} ${f(cx)} ${f(y - r)} c ${f(cx + k)} ${f(y - r)} ${f(cx + r)} ${f(y - k)} ${f(cx + r)} ${f(y)} c`;
    if (ring) { const [sr, sg, sb] = hex(ring); this.ops.push(`${f(cr)} ${f(cg)} ${f(cb)} rg ${f(sr)} ${f(sg)} ${f(sb)} RG 0.6 w ${path} B`); }
    else this.ops.push(`${f(cr)} ${f(cg)} ${f(cb)} rg ${path} f`);
  }
  line(x1: number, y1: number, x2: number, y2: number, color = '#d5d9e2', width = 0.6): void {
    const [r, g, b] = hex(color);
    this.ops.push(`${f(r)} ${f(g)} ${f(b)} RG ${f(width)} w ${f(x1)} ${f(A4.h - y1)} m ${f(x2)} ${f(A4.h - y2)} l S`);
  }
  rect(x: number, y: number, w: number, h: number, color: string): void {
    const [r, g, b] = hex(color);
    this.ops.push(`${f(r)} ${f(g)} ${f(b)} rg ${f(x)} ${f(A4.h - y - h)} ${f(w)} ${f(h)} re f`);
  }
  /** The finished file. */
  bytes(title = 'Class sheet'): Uint8Array {
    const objs: string[] = [];
    const n = this.pages.length;
    // 1 catalog, 2 pages, 3 font, 4 bold font, 5 info, then a page and its content for each page
    const kids = Array.from({ length: n }, (_, i) => `${6 + i * 2} 0 R`).join(' ');
    objs.push('<< /Type /Catalog /Pages 2 0 R >>');
    objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);
    objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const t = toCodes(title).map((c) => (c === 40 || c === 41 || c === 92 ? `\\${String.fromCharCode(c)}` : c > 126 ? `\\${c.toString(8)}` : String.fromCharCode(c))).join('');
    objs.push(`<< /Title (${t}) /Producer (Plenty Flow) >>`);
    this.pages.forEach((ops, i) => {
      objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(A4.w)} ${f(A4.h)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
      const body = ops.join('\n');
      objs.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    });
    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const at: number[] = [];
    objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    // every character above is one byte (codes 0-255), so lengths and offsets are byte counts
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }
}
