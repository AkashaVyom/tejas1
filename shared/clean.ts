/**
 * Nothing reaches a deck without going through here: operations from the network,
 * imported files and AI answers. Unknown fields are dropped, numbers and texts are
 * limited, and only safe addresses are kept.
 */
import type { Op } from './ops';
import { CHARTS, DIAGRAMS, EFFECTS, ITEM_TYPES, SHAPES, TRANSITIONS, type Anim, type Bg, type Deck, type Item, type Para, type Run, type Slide, type TextBox, type Theme } from './types';
import { THEMES } from './themes';

type Any = Record<string, unknown>;
export class Bad extends Error {}
const isObj = (v: unknown): v is Any => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown): Any => { if (!isObj(v)) throw new Bad('Something in this change is not valid'); return v; };
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown, min: number, max: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);
const one = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
export const id = (v: unknown): string => { if (typeof v !== 'string' || !/^[\w-]{1,48}$/.test(v)) throw new Bad('Bad id'); return v; };
export const color = (v: unknown, d = '@text'): string => (typeof v === 'string' && /^(#[0-9a-f]{6}([0-9a-f]{2})?|@[a-z0-9]{2,8}|none)$/i.test(v) ? v : d);
const font = (v: unknown, d = '@body') => (typeof v === 'string' && /^@?[\p{L}\p{N} _-]{1,60}$/u.test(v) ? v : d);

/** Pictures: uploaded files, or data kept inside a deck that lives only in this browser. */
export const imageSrc = (v: unknown): string => (typeof v === 'string' && (/^\/api\/files\/[\w-]{1,48}\/[\w-]{1,64}$/.test(v) || /^data:image\/(png|jpeg|webp|gif|avif);base64,[a-z0-9+/=]+$/i.test(v)) ? v : '');
export const webUrl = (v: unknown): string => { try { const u = new URL(String(v)); return u.protocol === 'https:' && String(v).length < 2000 ? u.href : ''; } catch { return ''; } };
export const linkUrl = (v: unknown): string => { const s = String(v ?? ''); if (/^#(next|prev|first|last|[\w-]{1,48})$/.test(s)) return s; try { const u = new URL(s); return /^(https?|mailto|tel):$/.test(u.protocol) && s.length < 2000 ? u.href : ''; } catch { return ''; } };

function run(v: unknown): Run {
  const o = obj(v), r: Run = { t: str(o.t, 20000) };
  for (const k of ['b', 'i', 'u', 's'] as const) if (o[k]) r[k] = true;
  if (o.c) r.c = color(o.c);
  if (o.z) r.z = num(o.z, 4, 400, 24);
  if (o.f) r.f = font(o.f);
  if (o.v === 'sub' || o.v === 'sup') r.v = o.v;
  const a = o.a ? linkUrl(o.a) : ''; if (a) r.a = a;
  return r;
}
const ALIGN = ['left', 'center', 'right', 'justify'] as const;
function para(v: unknown): Para {
  const o = obj(v), p: Para = { r: arr(o.r, 500).map(run) };
  if (o.l === 'b' || o.l === 'n') p.l = o.l;
  if (o.d) p.d = Math.round(num(o.d, 0, 5, 0));
  if (o.al) p.al = one(o.al, ALIGN, 'left');
  return p;
}
function text(v: unknown): TextBox {
  const o = obj(v);
  const t: TextBox = { ps: arr(o.ps, 500).map(para), font: font(o.font), size: num(o.size, 4, 400, 24), color: color(o.color) };
  if (!t.ps.length) t.ps = [{ r: [] }];
  for (const k of ['b', 'i', 'u', 's', 'rtl'] as const) if (o[k]) t[k] = true;
  if (o.al) t.al = one(o.al, ALIGN, 'left');
  if (o.va) t.va = one(o.va, ['top', 'middle', 'bottom'] as const, 'top');
  if (o.lh !== undefined) t.lh = num(o.lh, 0.7, 4, 1.3);
  if (o.ls !== undefined) t.ls = num(o.ls, -10, 60, 0);
  if (o.pad !== undefined) t.pad = num(o.pad, 0, 200, 8);
  return t;
}

const FIELD: Record<string, (v: unknown) => unknown> = {
  mid: id, group: id,
  x: (v) => num(v, -20000, 20000, 0), y: (v) => num(v, -20000, 20000, 0), w: (v) => num(v, 1, 20000, 100), h: (v) => num(v, 1, 20000, 100),
  rot: (v) => num(v, -3600, 3600, 0) % 360, op: (v) => num(v, 0, 1, 1),
  flipX: Boolean, flipY: Boolean, lock: Boolean, hide: Boolean, shadow: Boolean, hint: Boolean,
  name: (v) => str(v, 120), alt: (v) => str(v, 1000), link: linkUrl,
  role: (v) => one(v, ['title', 'subtitle', 'body', 'body2', 'picture'] as const, 'body'),
  text,
  shape: (v) => { const o = obj(v); return { kind: one(o.kind, SHAPES, 'rect'), fill: color(o.fill, '@accent'), stroke: color(o.stroke, 'none'), sw: num(o.sw, 0, 60, 0), ...(o.dash ? { dash: true } : {}), ...(o.r !== undefined ? { r: num(o.r, 0, 500, 16) } : {}) }; },
  image: (v) => { const o = obj(v); return { src: imageSrc(o.src), fit: one(o.fit, ['cover', 'contain'] as const, 'cover'), ...(o.r ? { r: num(o.r, 0, 1000, 0) } : {}), ...(o.bright !== undefined ? { bright: num(o.bright, 0, 300, 100) } : {}), ...(o.contrast !== undefined ? { contrast: num(o.contrast, 0, 300, 100) } : {}), ...(o.px !== undefined ? { px: num(o.px, 0, 100, 50) } : {}), ...(o.py !== undefined ? { py: num(o.py, 0, 100, 50) } : {}) }; },
  icon: (v) => { const o = obj(v); return { name: str(o.name, 40), color: color(o.color, '@accent'), sw: num(o.sw, 0.5, 4, 1.75) }; },
  table: (v) => {
    const o = obj(v); const rows = arr(o.rows, 60).map((r) => arr(r, 20).map((c) => { const q = obj(c); return { t: str(q.t, 2000), ...(q.b ? { b: true } : {}), ...(q.al ? { al: one(q.al, ALIGN, 'left') } : {}), ...(q.bg ? { bg: color(q.bg) } : {}), ...(q.c ? { c: color(q.c) } : {}) }; }));
    const n = Math.max(1, ...rows.map((r) => r.length)); rows.forEach((r) => { while (r.length < n) r.push({ t: '' }); });
    const cols = arr(o.cols, n).map((x) => num(x, 0.02, 1000, 1));
    return { head: !!o.head, band: !!o.band, size: num(o.size, 6, 120, 20), rows: rows.length ? rows : [[{ t: '' }]], ...(cols.length === n ? { cols } : {}) };
  },
  chart: (v) => {
    const o = obj(v); const cats = arr(o.cats, 60).map((c) => str(c, 80));
    return { kind: one(o.kind, CHARTS, 'column'), title: str(o.title, 200), legend: !!o.legend, grid: !!o.grid, values: !!o.values, cats, series: arr(o.series, 12).map((s) => { const q = obj(s); return { name: str(q.name, 80), color: color(q.color, '@accent'), vals: cats.map((_, i) => num(arr(q.vals, 60)[i], -1e12, 1e12, 0)) }; }) };
  },
  diagram: (v) => { const o = obj(v); return { kind: one(o.kind, DIAGRAMS, 'process'), nodes: arr(o.nodes, 40).map((n) => { const q = obj(n); return { t: str(q.t, 200), ...(q.d ? { d: Math.round(num(q.d, 0, 4, 0)) } : {}), ...(q.c ? { c: color(q.c) } : {}) }; }) }; },
  math: (v) => { const o = obj(v); return { tex: str(o.tex, 4000), size: num(o.size, 6, 300, 40), color: color(o.color) }; },
  media: (v) => { const o = obj(v); return { kind: one(o.kind, ['video', 'audio'] as const, 'video'), src: webUrl(o.src), ...(o.auto ? { auto: true } : {}), ...(o.loop ? { loop: true } : {}) }; },
  embed: (v) => ({ src: webUrl(obj(v).src) }),
  poll: (v) => { const o = obj(v); return { q: str(o.q, 300), opts: arr(o.opts, 8).map((x) => str(x, 120)) }; },
};

function itemFields(o: Any, drop: boolean): Any {
  const out: Any = {};
  for (const [k, f] of Object.entries(FIELD)) if (k in o && o[k] !== undefined) { if (o[k] === null) { if (!drop) out[k] = null; } else out[k] = f(o[k]); }
  return out;
}
export function item(v: unknown): Item {
  const o = obj(v); const type = one(o.type, ITEM_TYPES, 'shape');
  const it = { x: 0, y: 0, w: 200, h: 120, ...itemFields(o, true), id: id(o.id), type } as Item;
  if (type === 'text' && !it.text) it.text = text({});
  if (type !== 'text' && !it[type]) throw new Bad('This item is missing its content');
  return it;
}
export function bg(v: unknown): Bg {
  const o = obj(v);
  if (o.type === 'gradient') return { type: 'gradient', from: color(o.from, '@bg'), to: color(o.to, '@surface'), angle: num(o.angle, 0, 360, 135) };
  if (o.type === 'image') return { type: 'image', src: imageSrc(o.src), dim: num(o.dim, 0, 1, 0) };
  return { type: 'color', color: color(o.color, '@bg') };
}
function anim(v: unknown): Anim {
  const o = obj(v); const kind = one(o.kind, ['in', 'emphasis', 'out'] as const, 'in');
  return { id: id(o.id), item: id(o.item), kind, fx: one(o.fx as string, EFFECTS[kind] as readonly string[], EFFECTS[kind][0]), on: one(o.on, ['click', 'with', 'after'] as const, 'click'), ms: num(o.ms, 50, 20000, 500), delay: num(o.delay, 0, 60000, 0), ...(o.dir ? { dir: one(o.dir, ['left', 'right', 'up', 'down'] as const, 'left') } : {}) };
}
const SLIDE: Record<string, (v: unknown) => unknown> = {
  section: (v) => str(v, 120), layout: (v) => str(v, 40), bg, notes: (v) => str(v, 20000), hidden: Boolean,
  tr: (v) => { const o = obj(v); return { fx: one(o.fx, TRANSITIONS, 'none'), ms: num(o.ms, 50, 10000, 500), ...(o.auto ? { auto: num(o.auto, 0.5, 3600, 5) } : {}) }; },
  anims: (v) => arr(v, 200).map(anim), secs: (v) => num(v, 0, 86400, 0),
};
const fields = (map: typeof SLIDE, o: Any, drop: boolean) => { const out: Any = {}; for (const [k, f] of Object.entries(map)) if (k in o && o[k] !== undefined) { if (o[k] === null) { if (!drop) out[k] = null; } else out[k] = f(o[k]); } return out; };
export function slide(v: unknown): Slide {
  const o = obj(v); const seen = new Set<string>();
  const items = arr(o.items, 400).map(item).filter((x) => !seen.has(x.id) && seen.add(x.id));
  return { anims: [], ...fields(SLIDE, o, true), id: id(o.id), items } as Slide;
}
export function theme(v: unknown): Theme {
  const o = obj(v), d = THEMES[0]; const hex = (k: keyof Theme) => { const c = color(o[k], ''); return c.startsWith('#') ? c : (d[k] as string); };
  return { id: str(o.id, 40) || 'custom', name: str(o.name, 60) || 'Custom', dark: !!o.dark, bg: hex('bg'), surface: hex('surface'), text: hex('text'), muted: hex('muted'), heading: hex('heading'), accent: hex('accent'), accent2: hex('accent2'), accent3: hex('accent3'), head: font(o.head, d.head).replace('@', ''), body: font(o.body, d.body).replace('@', '') };
}
const DECK: typeof SLIDE = {
  title: (v) => str(v, 200).trim() || 'Untitled deck', w: (v) => Math.round(num(v, 200, 4000, 1280)), h: (v) => Math.round(num(v, 200, 4000, 720)), theme,
  footer: (v) => { const o = obj(v); return { ...(o.text ? { text: str(o.text, 200) } : {}), ...(o.number ? { number: true } : {}), ...(o.date ? { date: true } : {}), ...(o.logo ? { logo: imageSrc(o.logo) } : {}) }; },
};
export const MAX_SLIDES = 400;
export function deck(v: unknown): Deck {
  const o = obj(v); const seen = new Set<string>();
  const slides = arr(o.slides, MAX_SLIDES).map(slide).filter((s) => !seen.has(s.id) && seen.add(s.id));
  if (!slides.length) throw new Bad('This deck has no slides');
  return { title: 'Untitled deck', w: 1280, h: 720, theme: THEMES[0], footer: {}, ...fields(DECK, o, true), v: 2, slides } as Deck;
}
/** Fields that must stay: they can be changed but not removed. */
const KEEP = new Set(['title', 'w', 'h', 'theme', 'footer', 'anims', 'x', 'y', 'text', 'shape', 'image', 'icon', 'table', 'chart', 'diagram', 'math', 'media', 'embed', 'poll']);
const noDrop = (p: Any, isShape = false) => { for (const k of Object.keys(p)) if (p[k] === null && KEEP.has(k) && !(isShape && k === 'text')) delete p[k]; return p; };

export function op(v: unknown): Op {
  const o = obj(v);
  const after = (x: unknown) => (x === null ? null : id(x));
  switch (o.o) {
    case 'deck': return { o: 'deck', p: noDrop(fields(DECK, obj(o.p), false)) };
    case 's+': return { o: 's+', s: slide(o.s), after: after(o.after) };
    case 's-': return { o: 's-', id: id(o.id) };
    case 's': return { o: 's', id: id(o.id), p: noDrop(fields(SLIDE, obj(o.p), false)) };
    case 's>': return { o: 's>', id: id(o.id), after: after(o.after) };
    case 'i+': return { o: 'i+', s: id(o.s), it: item(o.it), ...(o.after === undefined ? {} : { after: after(o.after) }) };
    case 'i-': return { o: 'i-', s: id(o.s), id: id(o.id) };
    // a shape may lose its text again (undo); other content can only be replaced
    case 'i': return { o: 'i', s: id(o.s), id: id(o.id), p: noDrop(itemFields(obj(o.p), false), true) };
    case 'i>': return { o: 'i>', s: id(o.s), id: id(o.id), after: after(o.after) };
    default: throw new Bad('Unknown change');
  }
}
