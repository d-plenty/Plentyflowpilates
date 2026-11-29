// Variety across weeks (0.8.0): movements taught at a studio again and again lately, and fresh ones
// from the same section to try instead. A gentle note, never a warning: regulars like favourites too.
import { sectionOf } from '../engine/vocab';
import type { ClassPlan, Data, Movement } from './types';

const DAY = 86400000;
/** "Taught a lot" means in this many of the last `WEEKS` weeks. */
export const WEEKS = 4;
export const OFTEN = 3;
/** A suggestion hasn't been taught at the studio for this many weeks. */
const FRESH_WEEKS = 8;

const slugsOfPlan = (p: ClassPlan | undefined) => [...new Set((p?.segments || []).flatMap((s) => s.items).filter((i) => !i.pause && i.slug).map((i) => i.slug!))];

/** For each library movement: in how many of the last `weeks` weeks it was taught at this studio.
 *  A teach logged before 0.8.0 has no list of movements, so the flow as it is now stands in. */
export function weeksTaught(d: Pick<Data, 'taught' | 'classes'>, studioId: string | undefined, now = new Date(), weeks = WEEKS): Map<string, number> {
  const seen = new Map<string, Set<number>>();
  const end = now.getTime();
  for (const t of d.taught) {
    if (!studioId || t.studioId !== studioId) continue;
    const age = end - new Date(t.at).getTime();
    if (!(age >= 0) || age >= weeks * 7 * DAY) continue;
    const week = Math.floor(age / (7 * DAY));
    for (const slug of t.slugs || slugsOfPlan(d.classes.find((c) => c.id === t.classId))) {
      if (!seen.has(slug)) seen.set(slug, new Set());
      seen.get(slug)!.add(week);
    }
  }
  return new Map([...seen].map(([k, v]) => [k, v.size]));
}

export interface Lately { slug: string; name: string; weeks: number; instead: Movement[] }

/** The movements in this flow taught at its studio in OFTEN of the last WEEKS weeks, each with up to
 *  three from its section that haven't been taught there for FRESH_WEEKS weeks and aren't in the flow. */
export function tooOften(plan: ClassPlan, studioId: string | undefined, d: Pick<Data, 'taught' | 'classes' | 'favMoves'>, lib: { list: Movement[]; map: Record<string, Movement> }, now = new Date()): Lately[] {
  if (!studioId) return [];
  // this flow being taught today shouldn't count against itself
  const today = now.toLocaleDateString('en-CA');
  const others = { ...d, taught: d.taught.filter((t) => !(t.classId === plan.id && new Date(t.at).toLocaleDateString('en-CA') === today)) };
  const recent = weeksTaught(others, studioId, now);
  const longer = weeksTaught(others, studioId, now, FRESH_WEEKS);
  const inFlow = new Set(slugsOfPlan(plan));
  const fav = new Set(d.favMoves || []);
  const apparatus = plan.apparatus === 'mixed' ? null : plan.apparatus;
  const out: Lately[] = [];
  for (const slug of inFlow) {
    const n = recent.get(slug) || 0;
    const mv = lib.map[slug];
    if (n < OFTEN || !mv) continue;
    const section = sectionOf(mv);
    const instead = lib.list
      .filter((m) => !m.hidden && !inFlow.has(m.slug) && !longer.has(m.slug) && sectionOf(m) === section && (!apparatus || m.apparatus === apparatus))
      .sort((a, b) => Number(fav.has(b.slug)) - Number(fav.has(a.slug)) || Number(b.position === mv.position) - Number(a.position === mv.position) || a.name.localeCompare(b.name))
      .slice(0, 3);
    out.push({ slug, name: mv.name, weeks: n, instead });
  }
  return out.sort((a, b) => b.weeks - a.weeks || a.name.localeCompare(b.name));
}
