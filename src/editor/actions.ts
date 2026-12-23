import { layoutItems, newSlide, plain, relayout, textItem, uid, type LayoutId } from '../../shared/build';
import * as clean from '../../shared/clean';
import type { Op } from '../../shared/ops';
import type { Item, Slide } from '../../shared/types';
import { why } from '../lib/api';
import { ownPictures, putPicture } from '../lib/pictures';
import { addItems, change, curSlide, edit, go, patchItems, select, selected, useDeck } from '../lib/store';
import { toast } from '../ui/toast';

const st = useDeck.getState;
export const freshItems = (items: Item[], dx = 0, dy = 0): Item[] => { const g = new Map<string, string>(); return items.map((x) => ({ ...x, id: uid(), mid: uid(), x: x.x + dx, y: x.y + dy, lock: undefined, ...(x.group ? { group: g.get(x.group) ?? (g.set(x.group, uid()), g.get(x.group)!) } : {}) })).map((x) => JSON.parse(JSON.stringify(x)) as Item); };
/** A copy of a slide. Items keep their `mid`, so Morph can move them between the two slides. */
export function copySlide(s: Slide, link = true): Slide { const ids = new Map(s.items.map((x) => [x.id, uid()])); return { ...s, id: uid(), section: undefined, items: s.items.map((x) => ({ ...x, id: ids.get(x.id)!, mid: link ? (x.mid ?? x.id) : uid() })), anims: s.anims.map((a) => ({ ...a, id: uid(), item: ids.get(a.item) ?? a.item })) }; }

export function addSlide(kind: LayoutId = 'content') { const d = st().deck!, s = newSlide(kind, d.w, d.h); change([{ o: 's+', s: { ...s, ...(curSlide().tr ? { tr: curSlide().tr } : {}) }, after: st().slideId }]); go(s.id); }
export function duplicateSlide(id = st().slideId) { const s = st().deck!.slides.find((x) => x.id === id)!, c = copySlide(s); change([{ o: 's+', s: c, after: id }]); go(c.id); }
export function removeSlide(id = st().slideId) { const d = st().deck!, i = d.slides.findIndex((x) => x.id === id); if (d.slides.length < 2) return toast('A deck needs at least one slide.'); const next = d.slides[i + 1] ?? d.slides[i - 1]; const sec = d.slides[i].section, ops: Op[] = [{ o: 's-', id }]; if (sec && d.slides[i + 1] && !d.slides[i + 1].section) ops.push({ o: 's', id: d.slides[i + 1].id, p: { section: sec } }); change(ops); if (st().slideId === id || !st().deck!.slides.some((x) => x.id === st().slideId)) go(next.id); }
export function moveSlide(id: string, to: number) { const rest = st().deck!.slides.filter((x) => x.id !== id); change([{ o: 's>', id, after: to <= 0 ? null : rest[Math.min(to, rest.length) - 1].id }]); }
export function setLayout(kind: LayoutId) { const d = st().deck!, s = curSlide(), n = relayout(s, kind, d.w, d.h); const ops: Op[] = [...s.items.map((x): Op => ({ o: 'i-', s: s.id, id: x.id })), ...n.items.map((it): Op => ({ o: 'i+', s: s.id, it })), { o: 's', id: s.id, p: { layout: kind, anims: n.anims } }]; change(ops); select([]); }
/** Change the paper size and scale everything on it. */
export function resize(w: number, h: number) { const d = st().deck!, kx = w / d.w, ky = h / d.h, k = Math.min(kx, ky), ops: Op[] = [{ o: 'deck', p: { w, h } }]; for (const s of d.slides) for (const it of s.items) ops.push({ o: 'i', s: s.id, id: it.id, p: { x: Math.round(it.x * kx), y: Math.round(it.y * ky), w: Math.max(1, Math.round(it.w * kx)), h: Math.max(1, Math.round(it.h * ky)), ...(it.text ? { text: { ...it.text, size: Math.max(6, Math.round(it.text.size * k)), ps: it.text.ps.map((p) => ({ ...p, r: p.r.map((r) => (r.z ? { ...r, z: Math.max(6, r.z * k) } : r)) })) } } : {}), ...(it.table ? { table: { ...it.table, size: Math.max(6, it.table.size * k) } } : {}), ...(it.math ? { math: { ...it.math, size: Math.max(6, it.math.size * k) } } : {}) } }); change(ops); }

export const free = () => selected().filter((x) => !x.lock);
export function removeItems() { const s = st().slideId, l = free(); if (!l.length) { if (selected().length) toast('This is locked. Unlock it first.'); return; } change(l.map((x): Op => ({ o: 'i-', s, id: x.id }))); select([]); }
export function duplicateItems() { const l = selected(); if (l.length) addItems(freshItems(l, 24, 24)); }
export function order(to: 'front' | 'back' | 'up' | 'down') {
  const s = curSlide(), ids = s.items.map((x) => x.id), sel = s.items.filter((x) => st().sel.includes(x.id)).map((x) => x.id); if (!sel.length) return; const ops: Op[] = [];
  if (to === 'front') { let after = ids.filter((x) => !sel.includes(x)).pop() ?? null; for (const id of sel) { ops.push({ o: 'i>', s: s.id, id, after }); after = id; } }
  else if (to === 'back') { let after: string | null = null; for (const id of sel) { ops.push({ o: 'i>', s: s.id, id, after }); after = id; } }
  else if (to === 'up') { const top = Math.max(...sel.map((x) => ids.indexOf(x))); let after = ids.slice(top + 1).find((x) => !sel.includes(x)); if (!after) return; for (const id of sel) { ops.push({ o: 'i>', s: s.id, id, after }); after = id; } }
  else { const low = Math.min(...sel.map((x) => ids.indexOf(x))); if (!low) return; let after: string | null = ids[low - 2] ?? null; for (const id of sel) { ops.push({ o: 'i>', s: s.id, id, after }); after = id; } }
  change(ops);
}
export function group(on: boolean) { const g = on ? uid() : null; patchItems(() => ({ group: g })); }
export type Side = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export function align(a: Side) {
  const d = st().deck!, l = free(), one = l.length === 1 || new Set(l.map((x) => x.group ?? x.id)).size === 1; const bx = (q: Item[]) => ({ x: Math.min(...q.map((i) => i.x)), y: Math.min(...q.map((i) => i.y)), r: Math.max(...q.map((i) => i.x + i.w)), b: Math.max(...q.map((i) => i.y + i.h)) }); if (!l.length) return; const B = one ? { x: 0, y: 0, r: d.w, b: d.h } : bx(l);
  // a group moves as one piece
  const of = new Map<string, ReturnType<typeof bx>>(); for (const x of l) { const k = x.group ?? x.id; if (!of.has(k)) of.set(k, bx(l.filter((y) => (y.group ?? y.id) === k))); }
  patchItems((it) => { const g = of.get(it.group ?? it.id)!, w = g.r - g.x, h = g.b - g.y; const dx = a === 'left' ? B.x - g.x : a === 'right' ? B.r - w - g.x : a === 'center' ? (B.x + B.r) / 2 - w / 2 - g.x : 0, dy = a === 'top' ? B.y - g.y : a === 'bottom' ? B.b - h - g.y : a === 'middle' ? (B.y + B.b) / 2 - h / 2 - g.y : 0; return { x: Math.round(it.x + dx), y: Math.round(it.y + dy) }; });
}
export function spread(axis: 'x' | 'y') { const l = [...free()].sort((a, b) => a[axis] - b[axis]), z = axis === 'x' ? 'w' : 'h'; if (l.length < 3) return; const a = l[0], b = l[l.length - 1], gap = (b[axis] + b[z] - a[axis] - l.reduce((n, x) => n + x[z], 0)) / (l.length - 1); let at = a[axis]; const pos = new Map(l.map((x) => { const p = at; at += x[z] + gap; return [x.id, Math.round(p)]; })); patchItems((it) => ({ [axis]: pos.get(it.id) })); }
let look: Partial<Item> | null = null;
export const copyLook = () => { const it = selected()[0]; if (!it) return; look = { op: it.op, shadow: it.shadow, shape: it.shape, text: it.text }; toast('Style copied. Select something else and paste it.'); };
export const pasteLook = () => { if (!look) return toast('Copy a style first.'); const l = look; patchItems((it) => ({ op: l.op ?? null, shadow: l.shadow ?? null, ...(it.shape && l.shape ? { shape: { ...l.shape, kind: it.shape.kind } } : {}), ...(it.text && l.text ? { text: { ...l.text, ps: it.text.ps.map((p) => ({ ...p, r: p.r.map((r) => ({ t: r.t, ...(r.a ? { a: r.a } : {}) })) })) } } : {}) })); };

/* ---- pictures ---- */
export async function addPicture(f: Blob, into?: Item) {
  const id = st().id, slide = st().slideId; const busy = setTimeout(() => toast('Uploading the picture…'), 700);
  try {
    const { src, w, h } = await putPicture(id, f); const now = st(); if (now.id !== id) return; const d = now.deck!;
    if (into) { change([{ o: 'i-', s: slide, id: into.id }, { o: 'i+', s: slide, it: { ...into, id: uid(), type: 'image', shape: undefined, text: undefined, hint: undefined, name: undefined, image: { ...(into.image ?? { fit: 'cover' as const }), src } }, after: d.slides.find((x) => x.id === slide)?.items.map((x) => x.id).filter((_, i, l) => l[i + 1] === into.id)[0] ?? null }]); return; }
    const k = Math.min(1, (d.w * 0.6) / w, (d.h * 0.7) / h), W = Math.round(w * k), H = Math.round(h * k), n = curSlide().items.filter((x) => x.image).length % 5; if (now.slideId !== slide) return void change([{ o: 'i+', s: slide, it: { id: uid(), mid: uid(), type: 'image', x: (d.w - W) / 2, y: (d.h - H) / 2, w: W, h: H, image: { src, fit: 'cover' } } }]);
    addItems([{ id: uid(), mid: uid(), type: 'image', x: Math.round((d.w - W) / 2) + n * 24, y: Math.round((d.h - H) / 2) + n * 24, w: W, h: H, image: { src, fit: 'cover' } }]);
  } catch (e) { toast(why(e), 'bad'); } finally { clearTimeout(busy); }
}
export function pickFile(accept: string, multiple = false): Promise<File[]> { return new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.onchange = () => ok([...(i.files ?? [])]); i.oncancel = () => ok([]); i.click(); }); }
export const pickPicture = async (into?: Item) => { for (const f of await pickFile('image/*', !into)) await addPicture(f, into); };

/* ---- copy and paste ---- */
const TYPE = 'application/x-tejas'; let memory = '';
export function onCopy(e: ClipboardEvent, cut = false) { const items = selected(); memory = JSON.stringify(items.length ? { items } : { slides: [curSlide()] }); e.clipboardData?.setData(TYPE, memory); e.clipboardData?.setData('text/plain', (items.length ? items : curSlide().items).map((x) => plain(x.text)).filter(Boolean).join('\n\n') || ' '); e.preventDefault(); if (cut) { if (items.length) removeItems(); else removeSlide(); } }
let last = '', times = 0;
export async function paste(data?: DataTransfer | null) {
  const files = [...(data?.files ?? [])].filter((f) => f.type.startsWith('image/')); const raw = data ? data.getData(TYPE) : memory;
  if (!raw && files.length) { for (const f of files) await addPicture(f); return; }
  if (raw) {
    try {
      const j = JSON.parse(await ownPictures(raw, st().id)) as { items?: unknown[]; slides?: unknown[] };
      if (j.slides) { let after = st().slideId; const ops: Op[] = j.slides.map((x) => { const s = copySlide(clean.slide(x)); const op: Op = { o: 's+', s, after }; after = s.id; return op; }); change(ops); go(after); return; }
      if (j.items) { times = raw === last ? times + 1 : 1; last = raw; const here = curSlide().items, src = j.items.map(clean.item), same = src.some((x) => here.some((y) => y.x === x.x && y.y === x.y && y.type === x.type)); addItems(freshItems(src, same ? 24 * times : 0, same ? 24 * times : 0)); }
    } catch (e) { toast(why(e), 'bad'); } return;
  }
  const t = data?.getData('text/plain')?.trim(); if (!t) return; const d = st().deck!;
  if (/^https:\/\/\S+$/.test(t) && /youtu\.?be|vimeo\.com/.test(t)) return addItems([{ id: uid(), mid: uid(), type: 'embed', x: d.w * 0.2, y: d.h * 0.18, w: Math.round(d.w * 0.6), h: Math.round((d.w * 0.6 * 9) / 16), embed: { src: t } }]);
  const w = Math.min(d.w * 0.7, Math.max(300, t.length * 12)), lines = t.split('\n').length; addItems([textItem((d.w - w) / 2, d.h * 0.35, w, Math.max(48, Math.ceil((t.length * 13) / w + lines) * 34), t.slice(0, 20000))]);
}
export function addText(at?: { x: number; y: number }) { const d = st().deck!, w = 460, it = { ...textItem(at?.x ?? (d.w - w) / 2, at?.y ?? d.h * 0.42, w, 40, '', { hint: 'Write something', size: 28 }) }; addItems([it]); edit(it.id); }
export { layoutItems };
