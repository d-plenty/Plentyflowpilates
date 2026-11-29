// 0.8.0: timer cues, the printable class sheet, variety across weeks, next week's version,
// notes about the room, after-class reviews, and data from 0.7.0 coming across.
import { beforeEach, describe, expect, it } from 'vitest';
import { cleanData, cleanPlan, cleanShift, defaultSetup, newStudio } from '../src/lib/clean';
import { closeAllDrafts } from '../src/lib/drafts';
import { blockCount, changeClass, classTypesFor, makePlan, nextWeekOf, nextWeekTitle, openClass, saveOpenClass } from '../src/lib/plan';
import { _reset, addReview, classOf, duplicateClass, getData, library, logTaught, saveClass, saveStudio, seeReviews, setTick, studioOf } from '../src/lib/store';
import { addDays, repeatWeekly, roomForRepeats, saveShift, shiftOf } from '../src/lib/calendar';
import { cueFor } from '../src/lib/cues';
import { tooOften, weeksTaught } from '../src/lib/variety';
import { measure, Pdf, toCodes, wrap } from '../src/lib/pdf';
import { classSheet, type SheetInput } from '../src/lib/sheet';
import { merge, packOf } from '../src/lib/sync';
import { cleanSynced } from '../src/lib/lanSync';
import type { ClassPlan, Item, Shift } from '../src/lib/types';

beforeEach(() => { closeAllDrafts(); _reset(); });

function studio(name = 'Harbour') {
  const s = { ...newStudio(name, 'balanced_body'), reformers: 8, setup: defaultSetup(), props: { box: 1 } };
  saveStudio(s);
  return studioOf(s.id);
}
function flow(st = studio()) {
  const plan = makePlan({ classType: classTypesFor(st)[0], lengthMin: 50, level: 'mixed', goal: 'full_body', focusText: '', studio: st, draft: true });
  saveClass(plan);
  return classOf(plan.id)!;
}
const slugs = (p: ClassPlan) => p.segments.flatMap((s) => s.items).filter((i) => i.slug && !i.pause).map((i) => i.slug!);
const daysAgo = (n: number, now = new Date('2026-11-29T09:00:00')) => new Date(now.getTime() - n * 86400000).toISOString();
const NOW = new Date('2026-11-29T09:00:00');

describe('0.8.0: timer cues', () => {
  it('chimes at 30 seconds left on longer movements, and when time is up', () => {
    expect(cueFor(31, 30, 90)).toBe('soon');
    expect(cueFor(32, 29, 90)).toBe('soon');
    expect(cueFor(30, 29, 90)).toBeNull();
    expect(cueFor(1, 0, 90)).toBe('up');
    expect(cueFor(0, 0, 90)).toBeNull();
  });
  it('a short movement gets only the time-up cue', () => {
    expect(cueFor(31, 30, 45)).toBeNull();
    expect(cueFor(2, 0, 45)).toBe('up');
  });
  it('jumping to a new movement does not cue', () => {
    // going back to a 90 s movement resets the count to 90: nothing crossed
    expect(cueFor(90, 90, 90)).toBeNull();
  });
  it('the switches default to buzz on, chime off, and old settings get them', () => {
    const d = cleanData({ settings: { theme: 'dark' } });
    expect(d.settings.cueBuzz).toBe(true);
    expect(d.settings.cueChime).toBe(false);
    expect(cleanData({ settings: { cueChime: true, cueBuzz: false } }).settings).toMatchObject({ cueChime: true, cueBuzz: false });
  });
});

describe('0.8.0: after-class reviews', () => {
  it('are kept newest first and show until put away', () => {
    const c = flow();
    addReview(c.id, { worked: 'Core block flowed', change: '' }, '2026-11-21T08:00:00.000Z');
    addReview(c.id, { worked: '', change: 'Footwork ran long', studioName: 'Harbour' }, '2026-11-28T08:00:00.000Z');
    addReview(c.id, { worked: '  ', change: '' });
    const r = classOf(c.id)!.reviews!;
    expect(r.length).toBe(2);
    expect(r[0].change).toBe('Footwork ran long');
    expect(r[0].worked).toBeUndefined();
    seeReviews(c.id);
    expect(classOf(c.id)!.reviews!.every((x) => x.seen)).toBe(true);
  });
  it('saving the flow editor keeps reviews and ticks added while it was open', () => {
    const c = flow();
    openClass(c.id);
    changeClass(c.id, (p) => { p.title = 'Renamed'; });
    const item = c.segments[1].items[0].id;
    setTick(c.id, item, true);
    addReview(c.id, { worked: 'Lovely' });
    saveOpenClass(c.id);
    const saved = classOf(c.id)!;
    expect(saved.title).toBe('Renamed');
    expect(saved.reviews?.[0].worked).toBe('Lovely');
    expect(saved.ticks?.ids).toEqual([item]);
  });
  it('are cleaned: junk dropped, long text cut, at most 12', () => {
    const c = flow();
    const many = Array.from({ length: 20 }, (_, i) => ({ at: `2026-11-${String(i + 1).padStart(2, '0')}T08:00:00.000Z`, worked: `w${i}` }));
    const p = cleanPlan({ ...c, reviews: [...many, { at: 'nope', worked: 'x' }, { at: '2026-11-30', worked: '' }, 'junk', { at: '2026-11-30', change: 'y'.repeat(900) }] })!;
    expect(p.reviews!.length).toBe(12);
    expect(p.reviews![0].change!.length).toBe(600);
    expect(cleanPlan({ ...c, reviews: 'x' })!.reviews).toBeUndefined();
  });
  it('a duplicate or next week\'s version starts with none', () => {
    const c = flow();
    addReview(c.id, { worked: 'Good' });
    setTick(c.id, c.segments[1].items[0].id, true);
    const d = duplicateClass(c.id)!;
    expect(d.reviews).toBeUndefined();
    expect(d.ticks).toBeUndefined();
    const n = nextWeekOf(classOf(c.id)!, (i) => i.slug || '').plan;
    expect(n.reviews).toBeUndefined();
    expect(n.ticks).toBeUndefined();
  });
});

describe('0.8.0: notes about the room', () => {
  const shift = (date: string, room?: string): Shift => ({ id: `sh${date.replace(/-/g, '')}`, date, name: 'Saturday mornings', slots: [{ id: `k${date.replace(/-/g, '')}`, start: '07:00', lengthMin: 50, ...(room ? { room } : {}) }], updatedAt: '2026-11-01T00:00:00.000Z' });
  it('are kept on a class, cut to 300 characters', () => {
    const s = cleanShift({ ...shift('2026-12-05'), slots: [{ id: 'k1', start: '07:00', lengthMin: 50, room: 'Two knees, one pregnancy' }, { id: 'k2', start: '08:00', lengthMin: 50, room: 'z'.repeat(400) }] })!;
    expect(s.slots[0].room).toBe('Two knees, one pregnancy');
    expect(s.slots[1].room!.length).toBe(300);
  });
  it('carry into weekly repeats, and can be copied to the weeks after', () => {
    const first = shift('2026-12-05', 'Two knees');
    saveShift(first);
    expect(repeatWeekly(shiftOf(first.id)!, '2026-12-26')).toBe(3);
    const all = getData().shifts.filter((x) => x.repeatId).sort((a, b) => a.date.localeCompare(b.date));
    expect(all.map((x) => x.slots[0].room)).toEqual(['Two knees', 'Two knees', 'Two knees', 'Two knees']);
    // change the second week and copy it on: only the weeks after it change
    const second = all[1];
    saveShift({ ...second, slots: [{ ...second.slots[0], room: 'Two knees, one new client' }] });
    expect(roomForRepeats(second.id, second.slots[0].id)).toBe(2);
    const after = getData().shifts.filter((x) => x.repeatId).sort((a, b) => a.date.localeCompare(b.date)).map((x) => x.slots[0].room);
    expect(after).toEqual(['Two knees', 'Two knees, one new client', 'Two knees, one new client', 'Two knees, one new client']);
    expect(roomForRepeats(second.id, second.slots[0].id)).toBe(0);
  });
  it('a shift that doesn\'t repeat has nothing to copy to', () => {
    saveShift(shift('2026-12-05', 'x'));
    expect(roomForRepeats('sh20261205', 'k20261205')).toBe(0);
  });
});

describe('0.8.0: variety across weeks', () => {
  it('remembers what was taught each time', () => {
    const st = studio();
    const c = flow(st);
    logTaught(c, st, 50);
    expect(getData().taught[0].slugs!.sort()).toEqual([...new Set(slugs(c))].sort());
  });
  it('counts the weeks each movement was taught at a studio, in the last four', () => {
    const st = studio();
    const other = studio('Elsewhere');
    const c = flow(st);
    for (const n of [2, 9, 16, 30]) logTaught(c, st, 50, undefined, daysAgo(n));
    logTaught(c, other, 50, undefined, daysAgo(3));
    const w = weeksTaught(getData(), st.id, NOW);
    expect(w.get(slugs(c)[0])).toBe(3);
    expect(weeksTaught(getData(), other.id, NOW).get(slugs(c)[0])).toBe(1);
  });
  it('two classes in one week count as one week', () => {
    const st = studio();
    const c = flow(st);
    for (const n of [1, 2, 3]) logTaught(c, st, 50, undefined, daysAgo(n));
    expect(weeksTaught(getData(), st.id, NOW).get(slugs(c)[0])).toBe(1);
  });
  it('flags movements taught in 3 of the last 4 weeks and suggests fresh ones from the same section', () => {
    const st = studio();
    const c = flow(st);
    for (const n of [3, 10, 17]) logTaught(c, st, 50, undefined, daysAgo(n));
    const lately = tooOften(c, st.id, getData(), library(), NOW);
    expect(lately.length).toBe(new Set(slugs(c)).size);
    const inFlow = new Set(slugs(c));
    for (const x of lately) {
      expect(x.weeks).toBe(3);
      for (const m of x.instead) { expect(inFlow.has(m.slug)).toBe(false); expect(m.apparatus).toBe(c.apparatus === 'mat' ? 'mat' : 'reformer'); }
    }
    expect(lately.some((x) => x.instead.length > 0)).toBe(true);
  });
  it('twice in four weeks is fine, and so is another studio', () => {
    const st = studio();
    const c = flow(st);
    for (const n of [3, 10]) logTaught(c, st, 50, undefined, daysAgo(n));
    expect(tooOften(c, st.id, getData(), library(), NOW)).toEqual([]);
    expect(tooOften(c, studio('New place').id, getData(), library(), NOW)).toEqual([]);
    expect(tooOften(c, undefined, getData(), library(), NOW)).toEqual([]);
  });
  it('teaches logged before 0.8.0 (no list of movements) count the flow as it is now', () => {
    const st = studio();
    const c = flow(st);
    for (const n of [3, 10, 17]) logTaught(c, st, 50, undefined, daysAgo(n));
    _reset(cleanData({ ...JSON.parse(JSON.stringify(getData())), taught: getData().taught.map(({ slugs: _, ...t }) => t) }));
    expect(getData().taught.every((t) => !t.slugs)).toBe(true);
    expect(tooOften(classOf(c.id)!, st.id, getData(), library(), NOW).length).toBeGreaterThan(0);
  });
  it('teaching it today does not count against itself', () => {
    const st = studio();
    const c = flow(st);
    for (const n of [10, 17]) logTaught(c, st, 50, undefined, daysAgo(n));
    logTaught(c, st, 50, undefined, daysAgo(0));
    expect(tooOften(c, st.id, getData(), library(), NOW)).toEqual([]);
  });
  it('suggestions skip movements taught there in the last 8 weeks', () => {
    const st = studio();
    const c = flow(st);
    for (const n of [3, 10, 17]) logTaught(c, st, 50, undefined, daysAgo(n));
    const first = tooOften(c, st.id, getData(), library(), NOW).find((x) => x.instead.length)!;
    const used = first.instead[0];
    const other = { ...flow(st), segments: [{ id: 's1', name: 'Main', role: 'build', items: [{ id: 'i1', slug: used.slug }] }] } as ClassPlan;
    saveClass(other);
    logTaught(other, st, 50, undefined, daysAgo(60));
    logTaught(other, st, 50, undefined, daysAgo(70));
    expect(tooOften(c, st.id, getData(), library(), NOW).find((x) => x.slug === first.slug)!.instead.map((m) => m.slug)).toContain(used.slug);
    logTaught(other, st, 50, undefined, daysAgo(20));
    expect(tooOften(c, st.id, getData(), library(), NOW).find((x) => x.slug === first.slug)!.instead.map((m) => m.slug)).not.toContain(used.slug);
  });
});

describe("0.8.0: next week's version", () => {
  it('numbers the weeks', () => {
    expect(nextWeekTitle('Core flow')).toBe('Core flow · week 2');
    expect(nextWeekTitle('Core flow · week 2')).toBe('Core flow · week 3');
    expect(nextWeekTitle('Core flow · Week 9')).toBe('Core flow · week 10');
  });
  it('swaps in a library harder version and keeps what it was as the easier option', () => {
    const lib = library();
    const mv = lib.list.find((m) => (m.variations || []).length && m.apparatus === 'reformer')!;
    const harder = mv.variations![0];
    const item: Item = { id: 'i1', slug: mv.slug, reps: '10', load: { springs: ['heavy'] }, options: [{ id: 'o1', kind: 'progression', title: harder.name, ...(harder.springs ? { springs: harder.springs } : {}) }, { id: 'o2', kind: 'regression', title: 'Smaller range' }] };
    const plan = { ...flow(), segments: [{ id: 's1', name: 'Main', role: 'build', items: [item] }] } as ClassPlan;
    const { plan: next, swapped } = nextWeekOf(plan, () => mv.name);
    expect(swapped).toBe(1);
    expect(next.id).not.toBe(plan.id);
    const it0 = next.segments[0].items[0];
    expect(it0.variation).toBe(harder.name);
    expect(it0.reps).toBe('10');
    if (harder.springs?.length) expect(it0.load?.springs).toEqual(harder.springs);
    expect(it0.options![0]).toMatchObject({ kind: 'regression', title: mv.name, springs: ['heavy'] });
    expect(it0.options!.map((o) => o.title)).toContain('Smaller range');
    expect(it0.options!.some((o) => o.kind === 'progression' && o.title === harder.name)).toBe(false);
    // and the week after keeps going from there
    expect(nextWeekOf(next, () => mv.name).plan.title).toMatch(/week 3$/);
  });
  it("a harder option in the teacher's own words becomes a layer for everyone", () => {
    const plan = { ...flow(), segments: [{ id: 's1', name: 'Main', role: 'build', items: [{ id: 'i1', text: 'Lunge with rotation', options: [{ id: 'o1', kind: 'progression', title: 'Add a pulse at the end' }] }] }] } as ClassPlan;
    const { plan: next, swapped } = nextWeekOf(plan, (i) => i.text || '');
    expect(swapped).toBe(1);
    const it0 = next.segments[0].items[0];
    expect(it0.layers).toEqual([{ text: 'Add a pulse at the end' }]);
    expect(it0.options).toBeUndefined();
    expect(it0.text).toBe('Lunge with rotation');
  });
  it('movements with no harder option stay as they are, and the original is untouched', () => {
    const c = flow();
    const before = JSON.stringify(classOf(c.id));
    const { plan: next, swapped } = nextWeekOf(c, (i) => i.slug || '');
    expect(swapped).toBe(0);
    expect(blockCount(next)).toBe(blockCount(c));
    expect(JSON.stringify(classOf(c.id))).toBe(before);
    expect(cleanPlan(next)).not.toBeNull();
  });
});

describe('0.8.0: the PDF writer', () => {
  it('writes the font\'s codes, with the usual punctuation and accents', () => {
    expect(toCodes('Abc')).toEqual([65, 98, 99]);
    expect(toCodes('–')).toEqual([0x96]);
    expect(toCodes('’')).toEqual([0x92]);
    expect(toCodes('é·×')).toEqual([0xe9, 0xb7, 0xd7]);
    expect(toCodes('▲ up')).toEqual(toCodes('^ up'));
    expect(toCodes('ok 👍')).toEqual(toCodes('ok '));
    expect(toCodes('漢')).toEqual([63]);
  });
  it('measures and wraps to a width', () => {
    expect(measure('', 10)).toBe(0);
    expect(measure('iiii', 10)).toBeLessThan(measure('MMMM', 10));
    const lines = wrap('Lunge out and in with rotation and a long hold at the end of each set', 10, 120);
    expect(lines.length).toBeGreaterThan(2);
    for (const l of lines) expect(measure(l, 10)).toBeLessThanOrEqual(120);
    expect(wrap('Supercalifragilisticexpialidocious', 10, 40).every((l) => measure(l, 10) <= 40)).toBe(true);
  });
  it('makes a well-formed file: header, objects at the offsets the table says, and an end', () => {
    const pdf = new Pdf();
    pdf.text(40, 40, 'Hello (world) \\ test', 12, { bold: true });
    pdf.circle(100, 100, 4, '#d33');
    pdf.addPage();
    pdf.line(0, 0, 10, 10);
    const bytes = pdf.bytes('A title');
    const text = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text).toContain('(Hello \\(world\\) \\\\ test)');
    const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(xref, xref + 4)).toBe('xref');
    const offsets = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(text.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    // each content stream is as long as it says
    for (const m of text.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
      const start = m.index! + m[0].length;
      expect(text.slice(start + Number(m[1]), start + Number(m[1]) + 10)).toBe('\nendstream');
    }
  });
});

describe('0.8.0: the class sheet', () => {
  const input = (plan: ClassPlan): SheetInput => ({
    plan, studioName: 'Harbour', levelName: 'Mixed', when: 'Sat 5 Dec, 7:00', room: 'Two knees', props: 'Box',
    colorOf: () => '#c33', minutesOf: () => 8,
    rowOf: (i) => ({ name: i.text || library().map[i.slug!]?.name || '?', reps: i.reps, loads: i.load?.springs, alt: i.alt?.springs, details: i.note ? [i.note] : [] }),
  });
  const pages = (b: Uint8Array) => Number(/\/Count (\d+)/.exec(Array.from(b.slice(0, 2000), (x) => String.fromCharCode(x)).join(''))![1]);
  it('a usual class fits one A4 page', () => {
    const c = flow();
    const b = classSheet(input(c));
    expect(pages(b)).toBe(1);
    const text = Array.from(b, (x) => String.fromCharCode(x)).join('');
    expect(text).toContain('(Two knees)');
    expect(text).toContain(`(${c.segments[0].name})`);
  });
  it('a very long one runs on to more pages, numbered', () => {
    const c = flow();
    const big = { ...c, segments: c.segments.map((s) => ({ ...s, items: [...s.items, ...s.items, ...s.items].map((i, k) => ({ ...i, id: `${i.id}${k}`, note: 'A long note to make each row taller than usual, with plenty of words.' })) })) };
    const b = classSheet(input(big));
    expect(pages(b)).toBeGreaterThan(1);
    expect(Array.from(b, (x) => String.fromCharCode(x)).join('')).toContain('(page 2)');
  });
  it('an empty flow and odd text still make a file', () => {
    const c = { ...flow(), title: 'Émilie’s (class) 👍', segments: [] } as ClassPlan;
    expect(pages(classSheet(input(c)))).toBe(1);
  });
});

describe('0.8.0: data from 0.7.0 comes across, and syncs', () => {
  it('a 0.7.0 backup loads with nothing lost and nothing new needed', () => {
    const st = studio();
    const c = flow(st);
    logTaught(c, st, 50);
    saveShift({ id: 'sh1', date: '2026-12-05', name: 'Sat', studioId: st.id, slots: [{ id: 'k1', start: '07:00', lengthMin: 50, flowId: c.id }], updatedAt: '2026-11-01T00:00:00.000Z' });
    const old = JSON.parse(JSON.stringify(getData()));
    delete old.settings.cueChime; delete old.settings.cueBuzz;
    for (const t of old.taught) delete t.slugs;
    const d = cleanData(old);
    expect(d.classes.find((x) => x.id === c.id)!.segments.length).toBe(c.segments.length);
    expect(d.shifts[0].slots[0].flowId).toBe(c.id);
    expect(d.taught.length).toBe(1);
    expect(d.settings.cueBuzz).toBe(true);
  });
  it('reviews, room notes and what was taught travel in a sync pack', () => {
    const st = studio();
    const c = flow(st);
    addReview(c.id, { change: 'Shorter footwork' });
    logTaught(c, st, 50);
    saveShift({ id: 'sh1', date: '2026-12-05', name: 'Sat', slots: [{ id: 'k1', start: '07:00', lengthMin: 50, room: 'Two knees' }], updatedAt: '2026-11-01T00:00:00.000Z' });
    const pack = packOf(getData(), 'Sarah', '2026-11-29T00:00:00.000Z');
    const r = merge(cleanData({}), pack, cleanSynced);
    expect(r.data.classes.find((x) => x.id === c.id)!.reviews![0].change).toBe('Shorter footwork');
    expect(r.data.shifts[0].slots[0].room).toBe('Two knees');
    expect(r.data.taught[0].slugs!.length).toBeGreaterThan(0);
  });
  it('the week after a weekly shift keeps its own date maths', () => {
    expect(addDays('2026-12-26', 7)).toBe('2027-01-02');
  });
});
