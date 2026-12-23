import type { Anim, Slide } from '../../shared/types';

/** Animations grouped by click. The first group runs by itself when the slide opens. */
export function groups(s: Slide): Anim[][] {
  const out: Anim[][] = [[]]; const ids = new Set(s.items.filter((x) => !x.hide && !x.hint).map((x) => x.id));
  for (const a of s.anims) { if (!ids.has(a.item)) continue; if (a.on === 'click') out.push([a]); else out[out.length - 1].push(a); }
  return out;
}
/** When each animation of a group starts, in milliseconds. */
export function times(g: Anim[]): { a: Anim; at: number }[] { let start = 0, end = 0; return g.map((a, i) => { if (i && a.on === 'after') start = end; const at = start + a.delay; end = Math.max(end, at + a.ms); return { a, at }; }); }
/** What cannot be seen once `step` clicks are done. */
export function hiddenAt(s: Slide, step: number): Set<string> {
  const g = groups(s), h = new Set<string>(); const first = new Map<string, Anim>(); for (const a of g.flat()) if (!first.has(a.item) && a.kind !== 'emphasis') first.set(a.item, a);
  for (const [i, a] of first) if (a.kind === 'in') h.add(i);
  for (const a of g.slice(0, step + 1).flat()) if (a.kind === 'in') h.delete(a.item); else if (a.kind === 'out') h.add(a.item);
  return h;
}
