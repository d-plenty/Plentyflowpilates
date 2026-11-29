// The printable class sheet (0.8.0): one A4 page for the clipboard by the reformer. Parts in order,
// movements with springs as coloured dots, reps, blocks, props and the room notes. When a flow is
// too long for one page the type and spacing get a little smaller first (movement names never below
// 8.5 pt), then it runs on to a second page.
import { A4, measure, Pdf, wrap } from './pdf';
import type { ClassPlan, Item, Segment } from './types';

export interface SheetRow { name: string; reps?: string; loads?: string[]; alt?: string[]; details: string[]; written?: boolean }
export interface SheetInput {
  plan: ClassPlan;
  studioName: string;
  /** "Sat 5 Dec, 7:00": the next time it's on, if it is planned. */
  when?: string;
  room?: string;
  props?: string;
  levelName: string;
  /** Colour for a spring level at this studio. */
  colorOf: (level: string) => string;
  rowOf: (item: Item) => SheetRow;
  minutesOf: (seg: Segment) => number;
}

const M = 40; // margin
const INK = '#1d2433', SOFT = '#5b6474', LINE = '#d5d9e2', ACC = '#2f6fd1', TINT = '#eef3fb';

interface Cmd { h: number; draw: (pdf: Pdf, y: number) => void }

function layout(s: SheetInput, k: number): Cmd[] {
  const W = A4.w - 2 * M;
  const sz = { title: 17 * k, sub: 9.5 * k, part: 11.5 * k, name: 10 * k, small: 8.6 * k };
  const out: Cmd[] = [];
  const lh = (size: number) => size * 1.3;
  // the top: title, then where and when
  const tl = wrap(s.plan.title || 'Flow', sz.title, W, true);
  out.push({ h: tl.length * lh(sz.title), draw: (p, y) => tl.forEach((t, i) => p.text(M, y + sz.title + i * lh(sz.title), t, sz.title, { bold: true })) });
  const sub = [s.studioName, `${s.plan.lengthMin} min`, s.levelName, s.when].filter(Boolean).join('  ·  ');
  out.push({ h: lh(sz.sub) + 4, draw: (p, y) => p.text(M, y + sz.sub + 2, sub, sz.sub, { color: SOFT }) });
  const boxes: [string, string][] = [];
  if (s.props) boxes.push(['Props', s.props]);
  if (s.room) boxes.push(['The room', s.room]);
  for (const [label, text] of boxes) {
    const lines = wrap(text, sz.small, W - 74 * k - 12);
    const h = lines.length * lh(sz.small) + 8;
    out.push({ h: h + 4, draw: (p, y) => { p.rect(M, y + 2, W, h, TINT); p.text(M + 6, y + 2 + 4 + sz.small, label, sz.small, { bold: true, color: ACC }); lines.forEach((t, i) => p.text(M + 74 * k, y + 2 + 4 + sz.small + i * lh(sz.small), t, sz.small)); } });
  }
  out.push({ h: 6, draw: () => {} });

  const springW = 96 * k; // right-hand column for the dots
  const repsW = 70 * k;
  const nameW = W - springW - repsW - 22;
  const dots = (p: Pdf, x: number, y: number, loads: string[]) => {
    const r = 3.4 * k;
    loads.forEach((l, i) => p.circle(x + r + i * (r * 2 + 2), y, r, s.colorOf(l), '#9aa3b2'));
    return loads.length * (r * 2 + 2);
  };
  const groups = new Map((s.plan.groups || []).map((g) => [g.id, g.name]));
  let n = 0;
  for (const seg of s.plan.segments) {
    const items = seg.items;
    if (!items.length) continue;
    const mins = s.minutesOf(seg);
    const head = `${seg.name}${seg.bothSides ? '  (both sides)' : ''}`;
    if (!s.plan.noPhases) out.push({ h: lh(sz.part) + 8 * k, draw: (p, y) => {
      p.text(M, y + 4 * k + sz.part, head, sz.part, { bold: true, color: ACC });
      if (mins) { const t = `${mins} min`; p.text(M + W - measure(t, sz.sub), y + 4 * k + sz.part, t, sz.sub, { color: SOFT }); }
      p.line(M, y + 8 * k + lh(sz.part) - 2, M + W, y + 8 * k + lh(sz.part) - 2, ACC, 0.8);
    } });
    let group: string | undefined;
    for (const item of items) {
      if (item.group !== group) {
        group = item.group;
        if (group && groups.has(group)) {
          const g = `Block: ${groups.get(group)}`;
          out.push({ h: lh(sz.small) + 2, draw: (p, y) => p.text(M + 4, y + 2 + sz.small, g, sz.small, { bold: true, color: SOFT }) });
        }
      }
      const indent = item.group && groups.has(item.group) ? 10 : 0;
      if (item.pause) {
        const t = `${item.label || 'Timed line'}${item.duration ? `  ·  ${Math.round(item.duration / 60) || 1} min` : ''}`;
        out.push({ h: lh(sz.small) + 4, draw: (p, y) => p.text(M + 22 + indent, y + 2 + sz.small, t, sz.small, { color: SOFT }) });
        continue;
      }
      n++;
      const row = s.rowOf(item);
      const nameLines = wrap(row.name, sz.name, nameW - indent, true);
      const repLines = row.reps ? wrap(row.reps, sz.small, repsW) : [];
      const detail = row.details.flatMap((d) => wrap(d, sz.small, nameW + repsW - indent));
      const h = Math.max(nameLines.length * lh(sz.name), repLines.length * lh(sz.small)) + detail.length * lh(sz.small) + 6 * k;
      const num = n;
      out.push({ h, draw: (p, y) => {
        const base = y + 2 + sz.name;
        p.text(M + indent, base, `${num}.`, sz.small, { color: SOFT });
        nameLines.forEach((t, i) => p.text(M + 18 + indent, base + i * lh(sz.name), t, sz.name, { bold: true, color: INK }));
        repLines.forEach((t, i) => p.text(M + 22 + nameW, base + i * lh(sz.small), t, sz.small));
        // springs: one dot per spring, and "/" before the second option
        const sx = M + W - springW + 4, sy = base - sz.name * 0.33;
        let x = sx;
        if (row.loads?.length) x += dots(p, x, sy, row.loads);
        if (row.alt?.length) { p.text(x + 2, base, '/', sz.name, { color: SOFT }); x += 10; dots(p, x, sy, row.alt); }
        const top = base + Math.max(nameLines.length * lh(sz.name), repLines.length * lh(sz.small)) - lh(sz.name) + lh(sz.small);
        detail.forEach((t, i) => p.text(M + 18 + indent, top + i * lh(sz.small), t, sz.small, { color: SOFT }));
        p.line(M + 18 + indent, y + h, M + W, y + h, LINE, 0.4);
      } });
    }
    out.push({ h: 6 * k, draw: () => {} });
  }
  return out;
}

const TOP = M, BOTTOM = A4.h - M - 14;
const heightOf = (cmds: Cmd[]) => cmds.reduce((t, c) => t + c.h, 0);

/** The sheet as a PDF. */
export function classSheet(s: SheetInput): Uint8Array {
  // shrink a little to fit one page, never below 85%
  let k = 1;
  for (const try_ of [1, 0.94, 0.88, 0.85]) { k = try_; if (heightOf(layout(s, k)) <= BOTTOM - TOP) break; }
  const cmds = layout(s, k);
  const pdf = new Pdf();
  let y = TOP;
  const foot = (more = false) => { pdf.text(M, A4.h - M + 6, `Plenty Flow  ·  ${s.plan.title}`, 7.5, { color: SOFT }); if (more || pdf.pageCount > 1) { const t = `page ${pdf.pageCount}`; pdf.text(A4.w - M - measure(t, 7.5), A4.h - M + 6, t, 7.5, { color: SOFT }); } };
  for (const c of cmds) {
    if (y + c.h > BOTTOM && y > TOP) { foot(true); pdf.addPage(); y = TOP; }
    c.draw(pdf, y);
    y += c.h;
  }
  foot();
  return pdf.bytes(s.plan.title || 'Class sheet');
}
