/**
 * Every change to a deck is a small operation. The editor applies it straight away,
 * the Worker applies the same operation in order and passes it on to everybody else.
 * Changes to different things never fight; for the same field the last one wins.
 */
import type { Deck, DeckProps, Item, Slide, SlideProps } from './types';

/** A null value removes the field. */
export type Patch<T> = { [K in keyof T]?: T[K] | null };
export type Op =
  | { o: 'deck'; p: Patch<DeckProps> }
  | { o: 's+'; s: Slide; after: string | null }
  | { o: 's-'; id: string }
  | { o: 's'; id: string; p: Patch<SlideProps> }
  | { o: 's>'; id: string; after: string | null }
  | { o: 'i+'; s: string; it: Item; after?: string | null }
  | { o: 'i-'; s: string; id: string }
  | { o: 'i'; s: string; id: string; p: Patch<Omit<Item, 'id'>> }
  | { o: 'i>'; s: string; id: string; after: string | null };

function patch<T extends object>(o: T, p: object): T {
  const n = { ...o } as Record<string, unknown>;
  for (const [k, v] of Object.entries(p)) if (v === null || v === undefined) delete n[k]; else n[k] = v;
  return n as T;
}
/** Put `x` after the entry with id `after`: null means first, undefined or a missing id means last. */
function place<T extends { id: string }>(list: T[], x: T, after: string | null | undefined): T[] {
  const rest = list.filter((y) => y.id !== x.id);
  if (after === null) return [x, ...rest];
  const i = after === undefined ? -1 : rest.findIndex((y) => y.id === after);
  if (i < 0) return [...rest, x];
  return [...rest.slice(0, i + 1), x, ...rest.slice(i + 1)];
}
const onSlide = (d: Deck, id: string, f: (s: Slide) => Slide): Deck => {
  const i = d.slides.findIndex((s) => s.id === id);
  if (i < 0) return d;
  const n = f(d.slides[i]);
  if (n === d.slides[i]) return d;
  const slides = d.slides.slice(); slides[i] = n;
  return { ...d, slides };
};

export function apply(d: Deck, op: Op): Deck {
  switch (op.o) {
    case 'deck': return patch(d, op.p);
    case 's+': return d.slides.some((s) => s.id === op.s.id) ? d : { ...d, slides: place(d.slides, op.s, op.after) };
    // a deck always keeps one slide
    case 's-': return d.slides.length < 2 || !d.slides.some((s) => s.id === op.id) ? d : { ...d, slides: d.slides.filter((s) => s.id !== op.id) };
    case 's': return onSlide(d, op.id, (s) => patch(s, op.p));
    case 's>': { const s = d.slides.find((x) => x.id === op.id); return s && op.after !== op.id ? { ...d, slides: place(d.slides, s, op.after) } : d; }
    case 'i+': return onSlide(d, op.s, (s) => (s.items.some((x) => x.id === op.it.id) ? s : { ...s, items: place(s.items, op.it, op.after) }));
    case 'i-': return onSlide(d, op.s, (s) => (s.items.some((x) => x.id === op.id) ? { ...s, items: s.items.filter((x) => x.id !== op.id), anims: s.anims.filter((a) => a.item !== op.id) } : s));
    case 'i': return onSlide(d, op.s, (s) => { const i = s.items.findIndex((x) => x.id === op.id); if (i < 0) return s; const items = s.items.slice(); items[i] = patch(items[i], op.p); if (!items[i].text && items[i].type === 'text') items[i] = { ...items[i], text: s.items[i].text }; return { ...s, items }; });
    case 'i>': return onSlide(d, op.s, (s) => { const it = s.items.find((x) => x.id === op.id); return it && op.after !== op.id ? { ...s, items: place(s.items, it, op.after) } : s; });
  }
}
export const applyAll = (d: Deck, ops: Op[]) => ops.reduce(apply, d);

const before = (o: object, p: object) => Object.fromEntries(Object.keys(p).map((k) => [k, (o as Record<string, unknown>)[k] ?? null]));
const prev = (list: { id: string }[], id: string) => { const i = list.findIndex((x) => x.id === id); return i > 0 ? list[i - 1].id : null; };

/** The operations that take `op` back, worked out against the deck as it is before `op`. */
export function invert(d: Deck, op: Op): Op[] {
  const slide = 's' in op && typeof op.s === 'string' ? d.slides.find((s) => s.id === op.s) : undefined;
  switch (op.o) {
    case 'deck': return [{ o: 'deck', p: before(d, op.p) as Patch<DeckProps> }];
    case 's+': return [{ o: 's-', id: op.s.id }];
    case 's-': { const s = d.slides.find((x) => x.id === op.id); return s && d.slides.length > 1 ? [{ o: 's+', s, after: prev(d.slides, op.id) }] : []; }
    case 's': { const s = d.slides.find((x) => x.id === op.id); return s ? [{ o: 's', id: op.id, p: before(s, op.p) as Patch<SlideProps> }] : []; }
    case 's>': return [{ o: 's>', id: op.id, after: prev(d.slides, op.id) }];
    case 'i+': return [{ o: 'i-', s: op.s, id: op.it.id }];
    case 'i-': {
      const it = slide?.items.find((x) => x.id === op.id); if (!it || !slide) return [];
      const back: Op[] = [{ o: 'i+', s: op.s, it, after: prev(slide.items, op.id) }];
      if (slide.anims.some((a) => a.item === op.id)) back.push({ o: 's', id: op.s, p: { anims: slide.anims } });
      return back;
    }
    case 'i': { const it = slide?.items.find((x) => x.id === op.id); return it ? [{ o: 'i', s: op.s, id: op.id, p: before(it, op.p) as Patch<Omit<Item, 'id'>> }] : []; }
    case 'i>': return slide ? [{ o: 'i>', s: op.s, id: op.id, after: prev(slide.items, op.id) }] : [];
  }
}
/** Undo operations for a list of changes, newest first. */
export function invertAll(d: Deck, ops: Op[]): Op[] {
  const out: Op[][] = [];
  for (const op of ops) { out.unshift(invert(d, op)); d = apply(d, op); }
  return out.flat();
}
