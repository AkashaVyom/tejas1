/** Turns plain content into good-looking slides: used by new slides, templates, outlines and AI. */
import { series, themeById } from './themes';
import type { ChartKind, Deck, DiagramKind, Item, ItemType, Para, Role2, Slide, TextBox, Theme } from './types';

export const uid = () => { const a = crypto.getRandomValues(new Uint8Array(9)); let s = ''; for (const x of a) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]; return s; };

export const LAYOUTS = [
  ['title', 'Title'], ['section', 'Section'], ['content', 'Title and text'], ['two', 'Two columns'], ['compare', 'Compare'],
  ['picture', 'Picture right'], ['picture-left', 'Picture left'], ['number', 'Big number'], ['quote', 'Quote'], ['heading', 'Title only'], ['blank', 'Blank'],
] as const;
export type LayoutId = (typeof LAYOUTS)[number][0];

export interface Outline {
  layout?: LayoutId;
  title?: string; sub?: string;
  body?: string[]; body2?: string[]; head?: string; head2?: string;
  number?: string; quote?: string; by?: string;
  chart?: { kind: ChartKind; title?: string; cats: string[]; series: { name: string; vals: number[] }[] };
  diagram?: { kind: DiagramKind; nodes: string[] };
  table?: string[][];
  poll?: { q: string; opts: string[] };
  notes?: string; section?: string;
  /** another picture on the title slide: 1 split, 2 rings */
  look?: number;
}

/** '- point', '1. point' and two spaces per level; **bold** and *italic* are understood. */
export function paras(lines: string[], list?: 'b' | 'n'): Para[] {
  return lines.map((raw) => {
    const m = /^(\s*)(?:([-*•])|(\d+)[.)])?\s*(.*)$/.exec(raw)!;
    const p: Para = { r: [] };
    const l = m[2] ? 'b' : m[3] ? 'n' : list;
    if (l) p.l = l;
    const d = Math.min(4, Math.floor(m[1].replace(/\t/g, '  ').length / 2)); if (d) p.d = d;
    for (const part of m[4].split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/)) {
      if (!part) continue;
      if (part.startsWith('**') && part.length > 4) p.r.push({ t: part.slice(2, -2), b: true });
      else if (part.startsWith('*') && part.length > 2 && part.endsWith('*')) p.r.push({ t: part.slice(1, -1), i: true });
      else p.r.push({ t: part });
    }
    return p;
  });
}
export const plain = (t?: TextBox) => t?.ps.map((p) => p.r.map((r) => r.t).join('')).join('\n') ?? '';
/** Text with its list marks, the way `paras` reads it back. */
export const outlineLines = (t?: TextBox) => t?.ps.map((p) => '  '.repeat(p.d ?? 0) + (p.l === 'b' ? '- ' : p.l === 'n' ? '1. ' : '') + p.r.map((r) => (r.b ? `**${r.t}**` : r.t)).join('')) ?? [];

/** The biggest size (up to `max`) at which the text should fit its box. */
export function fitSize(ps: Para[], w: number, h: number, max: number, min = 14, lh = 1.35): number {
  for (let z = max; z > min; z -= 1) {
    const lines = ps.reduce((n, p) => n + Math.max(1, Math.ceil((p.r.reduce((a, r) => a + r.t.length, 0) * z * 0.54) / Math.max(40, w - (p.l ? z * 1.4 * ((p.d ?? 0) + 1) : 0)))), 0);
    if (lines * z * lh <= h) return z;
  }
  return min;
}

type TextOpts = Partial<TextBox> & { role?: Role2; hint?: string; name?: string };
export function textItem(x: number, y: number, w: number, h: number, ps: Para[] | string, o: TextOpts = {}): Item {
  const { role, hint, name, ...t } = o;
  const list = typeof ps === 'string' ? (ps ? paras(ps.split('\n')) : []) : ps;
  const empty = !list.some((p) => p.r.some((r) => r.t));
  return {
    id: uid(), mid: uid(), type: 'text', x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h),
    text: { ps: empty ? [{ r: [{ t: hint ?? '' }] }] : list, font: '@body', size: 24, color: '@text', lh: 1.35, pad: 0, ...t },
    ...(role ? { role } : {}), ...(name ? { name } : {}), ...(empty && hint ? { hint: true } : {}),
  };
}
export const shapeItem = (x: number, y: number, w: number, h: number, shape: Partial<NonNullable<Item['shape']>>, more: Partial<Item> = {}): Item => ({
  id: uid(), mid: uid(), type: 'shape', x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), shape: { kind: 'rect', fill: '@accent', stroke: 'none', sw: 0, ...shape }, ...more,
});
const decor = (x: number, y: number, w: number, h: number, s: Partial<NonNullable<Item['shape']>>, op = 1): Item => shapeItem(x, y, w, h, s, { name: 'Decoration', lock: true, ...(op < 1 ? { op } : {}) });

/** The items of a layout. Empty places come as hints that never show while presenting. */
export function layoutItems(kind: LayoutId, d: { title?: Para[]; sub?: Para[]; body?: Para[]; body2?: Para[]; head?: string; head2?: string; picture?: Item; look?: number }, W = 1280, H = 720): Item[] {
  const k = Math.min(W / 1280, H / 720), tall = H > W;
  const m = Math.round(80 * k), cw = W - m * 2;
  const title = (x: number, y: number, w: number, h: number, size: number, o: TextOpts = {}) =>
    textItem(x, y, w, h, d.title ?? '', { role: 'title', hint: 'Add a title', font: '@head', color: '@heading', b: true, lh: 1.12, size: fitSize(d.title ?? [], w * 0.95, h, Math.round(size * k), Math.round(20 * k), 1.14), va: 'bottom', ...o });
  const body = (x: number, y: number, w: number, h: number, ps: Para[] | undefined, role: Role2 = 'body', o: TextOpts = {}) =>
    textItem(x, y, w, h, ps ?? '', { role, hint: 'Add text', size: fitSize(ps ?? [], w, h, Math.round(32 * k), Math.round(14 * k), 1.45), lh: 1.42, ...o });
  const top = Math.round(64 * k), th = Math.round(76 * k), by = top + th + Math.round(36 * k), bh = H - by - Math.round(72 * k);
  const head = () => title(m, top, cw, th, 42);
  const gap = Math.round(48 * k), half = (cw - gap) / 2;
  const picture = (x: number, y: number, w: number, h: number): Item => d.picture
    ? { ...d.picture, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), role: 'picture' }
    : { ...shapeItem(x, y, w, h, { kind: 'round', fill: '@surface', r: 20 }), role: 'picture', hint: true, name: 'Picture place', text: { ps: [{ r: [{ t: 'Click to add a picture' }] }], font: '@body', size: Math.round(20 * k), color: '@muted', al: 'center', va: 'middle' } };
  switch (kind) {
    case 'title': return [
      ...(d.look === 1 ? [decor(W * 0.74, 0, W * 0.26, H, { fill: '@accent' }), decor(W * 0.74, H * 0.62, W * 0.26, H * 0.38, { fill: '@accent2' }), decor(W * 0.74 - H * 0.09, H * 0.62 - H * 0.09, H * 0.18, H * 0.18, { kind: 'ellipse', fill: '@bg' })]
        : d.look === 2 ? [1.3, 1, 0.7, 0.4].map((q, i) => decor(W - (H * q) / 2 - H * 0.12, H - (H * q) / 2 - H * 0.12, H * q, H * q, { kind: 'ellipse', fill: i === 3 ? '@accent' : 'none', stroke: i === 3 ? 'none' : '@accent', sw: 3 * k }, i === 3 ? 1 : 0.25 + i * 0.2))
        : [decor(W - H * 0.62, H * 0.1, H * 0.95, H * 0.95, { kind: 'ellipse', fill: '@surface' }), decor(W - H * 0.2, H * 0.07, H * 0.13, H * 0.13, { kind: 'ellipse', fill: '@accent' })]),
      title(m, H * 0.24, tall ? cw : cw * 0.72, H * 0.32, 72, { ls: -1 }), textItem(m, H * 0.6, tall ? cw : cw * 0.62, H * 0.14, d.sub ?? '', { role: 'subtitle', hint: 'Add a subtitle or your name', size: fitSize(d.sub ?? [], cw * 0.6, H * 0.14, Math.round(28 * k), 16), color: '@muted' }),
    ];
    case 'section': return [
      decor(0, 0, Math.round(20 * k), H, { fill: '@accent' }),
      title(m, H * 0.28, cw, H * 0.28, 64), textItem(m, H * 0.6, cw * 0.8, H * 0.14, d.sub ?? '', { role: 'subtitle', hint: 'What this part is about', size: Math.round(26 * k), color: '@muted' }),
    ];
    case 'two': return tall ? [head(), body(m, by, cw, bh / 2 - gap / 2, d.body), body(m, by + bh / 2 + gap / 2, cw, bh / 2 - gap / 2, d.body2, 'body2')] : [head(), body(m, by, half, bh, d.body), body(m + half + gap, by, half, bh, d.body2, 'body2')];
    case 'compare': {
      const card = (x: number, y: number, w: number, h: number, t: string, ps: Para[] | undefined, role: Role2, c: string) => { const p = Math.round(32 * k), hh = Math.round(40 * k); return [
        shapeItem(x, y, w, h, { kind: 'round', fill: '@surface', r: Math.round(20 * k) }, { name: 'Decoration' }),
        textItem(x + p, y + p, w - p * 2, hh, t, { font: '@head', b: true, size: Math.round(26 * k), color: c, hint: 'Heading', name: 'Card heading' }), body(x + p, y + p + hh + Math.round(16 * k), w - p * 2, h - p * 2 - hh - Math.round(16 * k), ps, role)]; };
      return tall ? [head(), ...card(m, by, cw, bh / 2 - gap / 2, d.head ?? '', d.body, 'body', '@accent'), ...card(m, by + bh / 2 + gap / 2, cw, bh / 2 - gap / 2, d.head2 ?? '', d.body2, 'body2', '@accent2')]
        : [head(), ...card(m, by, half, bh, d.head ?? '', d.body, 'body', '@accent'), ...card(m + half + gap, by, half, bh, d.head2 ?? '', d.body2, 'body2', '@accent3')];
    }
    case 'picture': case 'picture-left': {
      if (tall) return [picture(0, 0, W, H * 0.42), title(m, H * 0.46, cw, th * 1.6, 40), body(m, H * 0.46 + th * 1.6 + gap / 2, cw, H * 0.3, d.body)];
      const left = kind === 'picture-left', pw = W * 0.46, tx = left ? pw + gap : m, tw = W - pw - gap - m;
      return [picture(left ? 0 : W - pw, 0, pw, H), title(tx, top, tw, th * 1.7, 40), body(tx, top + th * 1.7 + gap / 1.6, tw, H - (top + th * 1.7 + gap / 1.6) - m, d.body)];
    }
    case 'number': return [
      title(m, H * 0.16, cw, H * 0.42, 190, { color: '@accent', ls: -4, hint: '87%' }),
      textItem(m, H * 0.62, cw * 0.8, H * 0.22, d.sub ?? d.body ?? '', { role: 'subtitle', hint: 'What this number means', size: Math.round(32 * k), color: '@text' }),
    ];
    case 'quote': return [
      textItem(m - 6, H * 0.08, 200 * k, 150 * k, '“', { font: '@head', b: true, size: Math.round(190 * k), color: '@accent', lh: 1, name: 'Decoration' }),
      title(m, H * 0.3, cw * 0.92, H * 0.36, 48, { va: 'top', hint: 'Write the quote here', lh: 1.25, b: false }), textItem(m, H * 0.74, cw, H * 0.1, d.sub ?? '', { role: 'subtitle', hint: 'Who said it', size: Math.round(24 * k), color: '@muted' }),
    ];
    case 'heading': return [head()];
    case 'blank': return [];
    default: return [head(), body(m, by, cw, bh, d.body)];
  }
}

export function newSlide(kind: LayoutId = 'content', W = 1280, H = 720): Slide {
  return { id: uid(), layout: kind, items: layoutItems(kind, {}, W, H), anims: [] };
}

/** Give a slide another layout and keep what is written on it. */
export function relayout(s: Slide, kind: LayoutId, W: number, H: number): Slide {
  const get = (r: Role2) => { const i = s.items.find((x) => x.role === r && !x.hint && x.type === 'text'); return i?.text?.ps; };
  const heads = s.items.filter((x) => x.name === 'Card heading' && !x.hint).map((x) => plain(x.text));
  const pic = s.items.find((x) => x.role === 'picture' && !x.hint) ?? (kind.startsWith('picture') ? s.items.find((x) => x.type === 'image') : undefined);
  let body = get('body'), body2 = get('body2'); const sub = get('subtitle');
  const twoCols = kind === 'two' || kind === 'compare', textOnly = kind === 'title' || kind === 'section' || kind === 'number' || kind === 'quote';
  if (!twoCols && body2) { body = [...(body ?? []), ...body2]; body2 = undefined; }
  if (!textOnly && sub && !body) body = sub;
  const items = layoutItems(kind, { title: get('title'), sub: sub ?? (textOnly ? body : undefined), body, body2, head: heads[0], head2: heads[1], picture: pic }, W, H);
  const keep = s.items.filter((x) => x !== pic && !x.hint && !x.role && x.name !== 'Decoration' && x.name !== 'Card heading');
  // text that has no place in the new layout stays on the slide instead of vanishing
  const lost = [kind === 'blank' || kind === 'heading' ? s.items.find((x) => x.role === 'body' && !x.hint) : undefined, kind === 'blank' ? s.items.find((x) => x.role === 'title' && !x.hint) : undefined, textOnly && sub && body ? s.items.find((x) => x.role === 'body' && !x.hint) : undefined, !kind.startsWith('picture') ? pic : undefined].filter((x): x is Item => !!x);
  const all = [...items, ...lost, ...keep];
  // keep the ids of matching places, so animations and Morph still know them
  for (const r of ['title', 'subtitle', 'body', 'body2', 'picture'] as const) { const a = s.items.find((x) => x.role === r && !x.hint), b = items.find((x) => x.role === r && !x.hint); if (a && b && !all.some((x) => x !== b && x.id === a.id)) { b.id = a.id; b.mid = a.mid; } }
  const ids = new Set(all.map((x) => x.id));
  return { ...s, layout: kind, items: all, anims: s.anims.filter((a) => ids.has(a.item)) };
}

const block = (type: ItemType, x: number, y: number, w: number, h: number, content: Partial<Item>): Item => ({ id: uid(), mid: uid(), type, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), ...content });
export const chartOf = (c: NonNullable<Outline['chart']>): Partial<Item> => ({ chart: { kind: c.kind, title: c.title ?? '', legend: c.series.length > 1 || c.kind === 'pie' || c.kind === 'doughnut', grid: true, values: c.series.length < 2, cats: c.cats, series: c.series.map((s, i) => ({ ...s, color: series[i % series.length] })) } });

export function outlineSlide(o: Outline, W = 1280, H = 720): Slide {
  const extra = o.chart || o.diagram || o.table || o.poll;
  const bodyPs = o.body?.length ? paras(o.body, 'b') : undefined, body2 = o.body2?.length ? paras(o.body2, 'b') : undefined;
  let layout: LayoutId = o.layout ?? (o.quote ? 'quote' : o.number ? 'number' : body2 ? 'two' : bodyPs || !o.sub ? 'content' : 'section');
  if (extra) layout = bodyPs ? 'two' : 'heading';
  const p1 = (s?: string) => (s ? paras([s.replace(/^[-*•]\s+/, '')]) : undefined);
  const items = layoutItems(layout, { title: p1(o.quote ?? o.number ?? o.title), sub: p1(o.by ?? o.sub ?? (o.number ? o.title : undefined)), body: bodyPs, body2, head: o.head, head2: o.head2, look: o.look }, W, H);
  if (extra) {
    const spot = items.findIndex((x) => x.role === 'body2'); const at = spot >= 0 ? items.splice(spot, 1)[0] : undefined;
    const k = Math.min(W / 1280, H / 720), top = 176 * k; const [x, y, w, h] = at ? [at.x, at.y, at.w, at.h] : [80 * k, top, W - 160 * k, H - top - 72 * k];
    if (o.chart) items.push(block('chart', x, y, w, h, chartOf(o.chart)));
    else if (o.diagram) items.push(block('diagram', x, y, w, h, { diagram: { kind: o.diagram.kind, nodes: o.diagram.nodes.map((n) => { const m = /^(\s*)(.*)$/.exec(n)!; const d = Math.floor(m[1].length / 2); return { t: m[2], ...(d ? { d } : {}) }; }) } }));
    else if (o.table) items.push(block('table', x, y, w, Math.min(h, o.table.length * 72 * k), { table: { head: true, band: true, size: Math.round(20 * k), rows: o.table.map((r) => r.map((t) => ({ t }))) } }));
    else if (o.poll) items.push(block('poll', x, y, w, h, { poll: o.poll }));
  }
  return { id: uid(), layout, items: items.filter((x) => !x.hint || x.role === "title" || x.role === "picture" || (x.role === "subtitle" && layout === "title")), anims: [], ...(o.notes ? { notes: o.notes } : {}), ...(o.section ? { section: o.section } : {}) };
}
export function makeDeck(title: string, theme: Theme | string, outline: Outline[], W = 1280, H = 720): Deck {
  return { v: 2, title, w: W, h: H, theme: typeof theme === 'string' ? themeById(theme) : theme, footer: { number: true }, slides: (outline.length ? outline : [{ layout: 'title' as const, title }]).map((o) => outlineSlide(o, W, H)) };
}

/** Markdown or plain text to slides: every heading (or --- line) starts a slide. */
export function readOutline(src: string): Outline[] {
  const out: Outline[] = []; let cur: Outline | null = null, inNotes = false, table: string[][] = [];
  const flush = () => { if (!cur) return; if (table.length > 1) cur.table = table; table = []; if (cur.title || cur.body?.length || cur.table) out.push(cur); cur = null; inNotes = false; };
  for (const raw of src.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd(), h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) { flush(); cur = { title: h[2].replace(/[*_`]/g, '') }; if (h[1].length === 1) cur.layout = out.length ? 'section' : 'title'; continue; }
    if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) { flush(); continue; }
    if (!line.trim()) continue;
    if (!cur) cur = {};
    const n = /^\s*(notes?|speaker notes)\s*:\s*(.*)$/i.exec(line);
    if (n) { inNotes = true; cur.notes = n[2]; continue; }
    if (inNotes) { cur.notes = `${cur.notes}\n${line.trim()}`.trim(); continue; }
    if (/^\s*\|.*\|\s*$/.test(line)) { const cells = line.trim().slice(1, -1).split('|').map((c) => c.trim()); if (!cells.every((c) => /^:?-+:?$/.test(c))) table.push(cells); continue; }
    if (/^\s*>\s?/.test(line)) { cur.quote = `${cur.quote ? cur.quote + ' ' : ''}${line.replace(/^\s*>\s?/, '')}`; cur.by ??= cur.title; continue; }
    if (cur.layout === 'title' || cur.layout === 'section') { if (/^\s*([-*•]|\d+[.)])\s/.test(line) || cur.sub) delete cur.layout; else { cur.sub = line.trim(); continue; } }
    if (cur.sub && !cur.layout) { cur.body = [cur.sub]; delete cur.sub; }
    (cur.body ??= []).push(/^\s*([-*•]|\d+[.)])\s/.test(line) ? line : line.trim());
  }
  flush();
  // long lists are split, so nothing falls off the slide
  return out.flatMap((o) => { if ((o.body?.length ?? 0) <= 9) return [o]; const parts: Outline[] = []; for (let i = 0; i < o.body!.length; i += 7) parts.push({ ...o, body: o.body!.slice(i, i + 7), title: i ? `${o.title ?? ''} (${parts.length + 1})` : o.title, ...(i ? { notes: undefined, table: undefined } : {}) }); return parts; });
}
