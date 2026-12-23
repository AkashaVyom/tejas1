import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import type { Op } from '../../shared/ops';
import { canEdit, type Deck, type Item } from '../../shared/types';
import { change, edit, select, useDeck } from '../lib/store';
import { isLine, ItemBody, SlideView } from '../render/SlideView';
import { cx } from '../ui/ui';
import { addPicture, addText, freshItems, pickPicture } from './actions';
import { ContextMenu } from './ContextMenu';
import { TableEdit } from './TableEdit';
import { TextEdit } from './TextEdit';

export const useView = create<{ zoom: number | 'fit'; real: number; grid: boolean; snap: boolean }>(() => ({ zoom: 'fit', real: 1, grid: false, snap: true }));
export const zoomBy = (k: number) => useView.setState((s) => ({ zoom: Math.min(4, Math.max(0.1, s.real * k)) }));
type Box = { x: number; y: number; w: number; h: number };
type Guide = { v: boolean; at: number };
const PAD = 48, DEG = Math.PI / 180;
const spin = (x: number, y: number, a: number) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
/** The straight box around a turned item. */
const outer = (i: Item): Box => { if (!i.rot) return i; const c = Math.abs(Math.cos(i.rot * DEG)), s = Math.abs(Math.sin(i.rot * DEG)), w = i.w * c + i.h * s, h = i.w * s + i.h * c; return { x: i.x + (i.w - w) / 2, y: i.y + (i.h - h) / 2, w, h }; };
const around = (l: Box[]): Box => { const x = Math.min(...l.map((b) => b.x)), y = Math.min(...l.map((b) => b.y)); return { x, y, w: Math.max(...l.map((b) => b.x + b.w)) - x, h: Math.max(...l.map((b) => b.y + b.h)) - y }; };

export function Canvas() {
  const deck = useDeck((s) => s.deck)!, slideId = useDeck((s) => s.slideId), sel = useDeck((s) => s.sel), editing = useDeck((s) => s.editing), can = canEdit(useDeck((s) => s.role)), people = useDeck((s) => s.people), cid = useDeck((s) => s.cid), votes = useDeck((s) => s.votes);
  const { zoom, grid, snap } = useView(); const scroll = useRef<HTMLDivElement>(null), paper = useRef<HTMLDivElement>(null), [room, setRoom] = useState({ w: 0, h: 0 });
  const [moved, setMoved] = useState<Map<string, Partial<Item>> | null>(null), [guides, setGuides] = useState<Guide[]>([]), [lasso, setLasso] = useState<Box | null>(null), [menu, setMenu] = useState<{ x: number; y: number } | null>(null), [ghosts, setGhosts] = useState<Item[]>([]), [turn, setTurn] = useState<string | null>(null);
  const slide = deck.slides.find((s) => s.id === slideId) ?? deck.slides[0], index = deck.slides.indexOf(slide);
  useLayoutEffect(() => { const el = scroll.current!; const f = () => setRoom({ w: el.clientWidth, h: el.clientHeight }); f(); const o = new ResizeObserver(f); o.observe(el); return () => o.disconnect(); }, []);
  const pad = room.w < 700 ? 14 : PAD, z = zoom === 'fit' ? Math.max(0.05, Math.min((room.w - pad * 2) / deck.w, (room.h - pad * 2 - (room.w < 700 ? 60 : 24)) / deck.h)) : zoom; useEffect(() => useView.setState({ real: z }), [z]);
  const zr = useRef(z); zr.current = z;
  // zoom with ctrl + wheel or a pinch on the trackpad
  useEffect(() => { const el = scroll.current!; const f = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); useView.setState({ zoom: Math.min(4, Math.max(0.1, zr.current * Math.exp(-e.deltaY * 0.0022))) }); }; el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f); }, []);

  const items = useMemo(() => (moved ? slide.items.map((x) => (moved.has(x.id) ? { ...x, ...moved.get(x.id) } : x)) : slide.items), [slide, moved]);
  const shownSlide = useMemo(() => (moved || ghosts.length ? { ...slide, items: [...items, ...ghosts] } : slide), [slide, items, moved, ghosts]);
  const chosen = items.filter((x) => sel.includes(x.id)), open = chosen.filter((x) => !x.lock);
  const at = (e: { clientX: number; clientY: number }) => { const r = paper.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / zr.current, y: (e.clientY - r.top) / zr.current }; };

  /** Follow the pointer until it is let go. `move` gets the distance in slide units. */
  const follow = (e: React.PointerEvent, move: (dx: number, dy: number, e: PointerEvent) => void, end: (changed: boolean, e: PointerEvent) => void) => {
    const x0 = e.clientX, y0 = e.clientY; let on = false; const touch = e.pointerType === 'touch';
    const m = (v: PointerEvent) => { if (v.pointerId !== e.pointerId) return; if (!on && Math.hypot(v.clientX - x0, v.clientY - y0) < (touch ? 7 : 3)) return; on = true; move((v.clientX - x0) / zr.current, (v.clientY - y0) / zr.current, v); };
    const u = (v: PointerEvent) => { if (v.pointerId !== e.pointerId) return; removeEventListener('pointermove', m); removeEventListener('pointerup', u); removeEventListener('pointercancel', u); setGuides([]); setTurn(null); end(on, v); };
    addEventListener('pointermove', m); addEventListener('pointerup', u); addEventListener('pointercancel', u);
  };
  const latest = useRef<Map<string, Partial<Item>>>(new Map());
  const preview = (m: Map<string, Partial<Item>>) => { latest.current = m; setMoved(m); };
  const commit = () => { const m = latest.current; if (m.size) change([...m].map(([id, p]): Op => ({ o: 'i', s: slide.id, id, p: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 10) / 10 : v])) }))); latest.current = new Map(); setMoved(null); };
  const lines = (skip: Set<string>) => { const o = slide.items.filter((x) => !skip.has(x.id) && !x.hide && x.name !== 'Decoration').map(outer), m = 80 * Math.min(deck.w / 1280, deck.h / 720); return { v: [0, deck.w / 2, deck.w, m, deck.w - m, ...o.flatMap((b) => [b.x, b.x + b.w / 2, b.x + b.w])], h: [0, deck.h / 2, deck.h, ...o.flatMap((b) => [b.y, b.y + b.h / 2, b.y + b.h])] }; };
  const near = (marks: number[], points: number[]) => { let best = 7 / zr.current, d = 0, hit: number | null = null; for (const p of points) for (const m of marks) if (Math.abs(m - p) < best) { best = Math.abs(m - p); d = m - p; hit = m; } return { d, hit }; };

  const drag = (e: React.PointerEvent, list: Item[]) => {
    const ids = new Set(list.map((x) => x.id)), L = lines(ids), b = around(list.map(outer)), copy = e.altKey;
    follow(e, (dx, dy, v) => {
      if (v.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const g: Guide[] = []; if (grid && !v.ctrlKey) { dx = Math.round((b.x + dx) / 20) * 20 - b.x; dy = Math.round((b.y + dy) / 20) * 20 - b.y; }
      else if (snap && !v.ctrlKey && !v.metaKey) { const x = near(L.v, [b.x + dx, b.x + dx + b.w / 2, b.x + dx + b.w]), y = near(L.h, [b.y + dy, b.y + dy + b.h / 2, b.y + dy + b.h]); if (x.hit !== null) { dx += x.d; g.push({ v: true, at: x.hit }); } if (y.hit !== null) { dy += y.d; g.push({ v: false, at: y.hit }); } }
      setGuides(g); if (copy) { setGhosts(list.map((x) => ({ ...x, id: `ghost-${x.id}`, x: x.x + dx, y: x.y + dy }))); latest.current = new Map([['', { x: dx, y: dy }]]); } else preview(new Map(list.map((x) => [x.id, { x: x.x + dx, y: x.y + dy }])));
    }, (on) => { if (copy) { const m = latest.current.get(''); latest.current = new Map(); setGhosts([]); if (on && m) { const c = freshItems(list, m.x, m.y); change(c.map((it): Op => ({ o: 'i+', s: slide.id, it }))); select(c.map((x) => x.id)); } } else if (on) commit(); });
  };
  const down = (e: React.PointerEvent) => {
    if ((e.target as Element).closest('[data-write],[data-ui]')) return; setMenu(null); if (e.button === 1) { e.preventDefault(); const el = scroll.current!, sx = el.scrollLeft, sy = el.scrollTop; return follow(e, (dx, dy) => { el.scrollLeft = sx - dx * zr.current; el.scrollTop = sy - dy * zr.current; }, () => {}); } if (e.button > 1) return;
    (document.activeElement as HTMLElement | null)?.blur?.(); const hit = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id, it = slide.items.find((x) => x.id === hit); if (editing && editing !== hit) edit(null);
    if (!it || (it.lock && !sel.includes(it.id) && it.name === 'Decoration')) {
      const from = at(e), had = e.shiftKey ? sel : []; if (!e.shiftKey) select([]); if (e.pointerType === 'touch') return;
      return follow(e, (dx, dy) => { const b = { x: Math.min(from.x, from.x + dx), y: Math.min(from.y, from.y + dy), w: Math.abs(dx), h: Math.abs(dy) }; setLasso(b); const inside = slide.items.filter((x) => { const o = outer(x); return !x.hide && !x.lock && o.x < b.x + b.w && o.x + o.w > b.x && o.y < b.y + b.h && o.y + o.h > b.y; }); const gr = new Set(inside.map((x) => x.group).filter(Boolean)); select([...new Set([...had, ...inside.map((x) => x.id), ...slide.items.filter((x) => gr.has(x.group)).map((x) => x.id)])]); }, () => setLasso(null));
    }
    if (editing === it.id) return; const mates = it.group && !(sel.length === 1 && sel[0] === it.id) ? slide.items.filter((x) => x.group === it.group).map((x) => x.id) : [it.id]; let now = sel;
    if (e.shiftKey) { now = sel.includes(it.id) ? sel.filter((x) => !mates.includes(x)) : [...sel, ...mates]; select(now); } else if (!sel.includes(it.id)) { now = mates; select(mates); }
    if (!can || !now.includes(it.id)) return; const list = slide.items.filter((x) => now.includes(x.id) && !x.lock); if (list.length) drag(e, list);
  };
  const dbl = (e: React.MouseEvent) => {
    if (!can || (e.target as Element).closest('[data-write],[data-ui]')) return; const hit = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id, it = slide.items.find((x) => x.id === hit);
    if (!it || (it.lock && it.name === 'Decoration')) { const p = at(e); if (p.x > 0 && p.y > 0 && p.x < deck.w && p.y < deck.h) addText({ x: p.x, y: p.y - 20 }); return; }
    if (it.lock) return; if (it.role === 'picture' && it.hint) return void pickPicture(it); if (it.group && sel.length > 1) select([it.id]); if (it.type === 'text' || it.type === 'table' || (it.type === 'shape' && !isLine(it.shape!.kind))) edit(it.id); else if (it.type === 'image') void pickPicture(it); else select([it.id]);
  };

  const size = (e: React.PointerEvent, hx: number, hy: number) => {
    e.stopPropagation(); if (e.button) return;
    if (open.length > 1) { const b = around(open.map(outer)), start = open; return follow(e, (dx, dy, v) => { let w = Math.max(10, b.w + hx * dx), h = Math.max(10, b.h + hy * dy); if (hx && hy && !v.shiftKey) { const k = Math.max(w / b.w, h / b.h); w = b.w * k; h = b.h * k; } const kx = w / b.w, ky = h / b.h, ox = hx < 0 ? b.x + b.w - w : b.x, oy = hy < 0 ? b.y + b.h - h : b.y; preview(new Map(start.map((i) => [i.id, { x: ox + (i.x - b.x) * kx, y: oy + (i.y - b.y) * ky, w: i.w * kx, h: i.h * ky, ...(i.text && hx && hy ? { text: { ...i.text, size: Math.max(4, Math.round(i.text.size * Math.min(kx, ky) * 10) / 10) } } : {}) }]))); }, (on) => on && commit()); }
    const i = open[0], a = (i.rot ?? 0) * DEG, c = [i.x + i.w / 2, i.y + i.h / 2], line = i.type === 'shape' && isLine(i.shape!.kind) && i.shape!.kind !== 'elbow', keep = i.type === 'image' || i.type === 'icon', L = lines(new Set([i.id]));
    if (line) { const [ex, ey] = spin((-hx * i.w) / 2, 0, a), fx = c[0] + ex, fy = c[1] + ey, [mx, my] = spin((hx * i.w) / 2, 0, a); return follow(e, (dx, dy, v) => { const tx = c[0] + mx + dx, ty = c[1] + my + dy; let ang = Math.atan2((ty - fy) * hx, (tx - fx) * hx); const len = Math.max(8, Math.hypot(tx - fx, ty - fy)); const s45 = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4); if (v.shiftKey || Math.abs(ang - s45) < 0.03) ang = s45; const [ux, uy] = spin((hx * len) / 2, 0, ang); preview(new Map([[i.id, { w: len, x: fx + ux - len / 2, y: fy + uy - i.h / 2, rot: ((ang / DEG) + 360) % 360 }]])); }, (on) => on && commit()); }
    follow(e, (dx, dy, v) => {
      let [lx, ly] = spin(dx, dy, -a); const g: Guide[] = [];
      if (!i.rot && snap && !v.ctrlKey && !v.metaKey) { if (hx) { const s = near(L.v, [(hx > 0 ? i.x + i.w : i.x) + lx]); if (s.hit !== null) { lx += s.d; g.push({ v: true, at: s.hit }); } } if (hy) { const s = near(L.h, [(hy > 0 ? i.y + i.h : i.y) + ly]); if (s.hit !== null) { ly += s.d; g.push({ v: false, at: s.hit }); } } } setGuides(g);
      let w = Math.max(8, i.w + hx * lx), h = Math.max(8, i.h + hy * ly); if (hx && hy && keep !== v.shiftKey) { const k = Math.max(w / i.w, h / i.h); w = i.w * k; h = i.h * k; }
      const [ox, oy] = spin((hx * (w - i.w)) / 2, (hy * (h - i.h)) / 2, a); preview(new Map([[i.id, { w, h, x: c[0] + ox - w / 2, y: c[1] + oy - h / 2 }]]));
    }, (on) => on && commit());
  };
  const rotate = (e: React.PointerEvent) => { e.stopPropagation(); const i = open[0], r = paper.current!.getBoundingClientRect(), x = r.left + (i.x + i.w / 2) * z, y = r.top + (i.y + i.h / 2) * z; follow(e, (_a, _b, v) => { let d = Math.atan2(v.clientY - y, v.clientX - x) / DEG + 90; const n = Math.round(d / 15) * 15; if (v.shiftKey || Math.abs(d - Math.round(d / 45) * 45) < 3) d = v.shiftKey ? n : Math.round(d / 45) * 45; d = Math.round((d + 360) % 360); setTurn(`${d}°`); preview(new Map([[i.id, { rot: d }]])); }, (on) => on && commit()); };

  const ctx = (e: React.MouseEvent) => { if ((e.target as Element).closest('[data-write]')) return; e.preventDefault(); if (!can) return; const hit = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id; const it = slide.items.find((x) => x.id === hit); if (it && !sel.includes(it.id)) select(it.group ? slide.items.filter((x) => x.group === it.group).map((x) => x.id) : [it.id]); if (!it) select([]); setMenu({ x: e.clientX, y: e.clientY }); };
  const drop = async (e: React.DragEvent) => { const f = [...e.dataTransfer.files].filter((x) => x.type.startsWith('image/')); if (!f.length || !can) return; e.preventDefault(); const hit = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id, place = slide.items.find((x) => x.id === hit && x.role === 'picture' && x.hint); for (const [i, x] of f.entries()) await addPicture(x, i ? undefined : place); };

  const bar = open.length ? (open.length > 1 ? around(open.map(outer)) : open[0]) : null, single = open.length === 1 ? open[0] : null, isL = !!single?.shape && isLine(single.shape.kind) && single.shape.kind !== 'elbow';
  const HANDLES = isL ? [[-1, 0], [1, 0]] : [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]; const cur = (hx: number, hy: number) => { const a = (Math.atan2(hy, hx) / DEG + (single?.rot ?? 0) + 360) % 180; return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][Math.round(a / 45) % 4]; };
  return (
    <div ref={scroll} data-canvas onPointerDown={down} onDoubleClick={dbl} onContextMenu={ctx} onDragOver={(e) => e.preventDefault()} onDrop={drop} className="relative min-h-0 min-w-0 flex-1 overflow-auto bg-[#0c111b] select-none" style={{ touchAction: zoom === 'fit' ? 'none' : 'pan-x pan-y pinch-zoom' }}>
      <div style={{ minWidth: '100%', minHeight: '100%', width: 'max-content', display: 'grid', placeItems: 'center', padding: `${pad}px ${pad}px ${pad + (room.w < 700 ? 60 : 24)}px`, boxSizing: 'border-box' }}>
        <div ref={paper} style={{ position: 'relative', width: deck.w * z, height: deck.h * z }}>
          <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 4, boxShadow: '0 0 0 1px #243044, 0 24px 70px rgba(0,0,0,.55)' }}>
            <div style={{ width: deck.w, height: deck.h, transform: `scale(${z})`, transformOrigin: '0 0' }}>
              <SlideView slide={shownSlide} deck={deck} index={index} mode="edit" votes={votes} body={(it) => (it.id !== editing || !can ? undefined : it.type === 'table' ? <TableEdit it={it} th={deck.theme} /> : it.type === 'text' ? <TextEdit key={it.id} it={it} th={deck.theme} /> : <><div style={{ position: 'absolute', inset: 0 }}><ShapeOnly it={it} deck={deck} /></div><div style={{ position: 'absolute', inset: 0, padding: 10, boxSizing: 'border-box' }}><TextEdit key={it.id} it={it} th={deck.theme} /></div></>)}>
                {grid && <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(to right,rgba(148,163,184,.25) 1px,transparent 1px),linear-gradient(to bottom,rgba(148,163,184,.25) 1px,transparent 1px)', backgroundSize: '20px 20px' }} />}
              </SlideView>
            </div>
          </div>
          {/* lines, frames and handles keep their size at every zoom */}
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            {people.filter((p) => p.cid !== cid && p.slide === slide.id).flatMap((p) => (p.sel ?? []).slice(0, 3).map((id, n) => { const i = items.find((x) => x.id === id); return i && <div key={p.cid + id} style={{ position: 'absolute', left: i.x * z, top: i.y * z, width: i.w * z, height: i.h * z, transform: `rotate(${i.rot ?? 0}deg)`, outline: `2px solid ${p.color}`, borderRadius: 2 }}>{!n && <span style={{ position: 'absolute', left: -2, bottom: '100%', background: p.color, color: '#080b12' }} className="rounded-t-md px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap">{p.name}</span>}</div>; }))}
            {chosen.map((i) => <div key={i.id} style={{ position: 'absolute', left: i.x * z, top: i.y * z, width: i.w * z, height: i.h * z, transform: `rotate(${i.rot ?? 0}deg)`, outline: `1.5px ${i.lock ? 'dashed' : 'solid'} ${i.lock ? '#94a3b8' : '#38bdf8'}`, borderRadius: 2 }} />)}
            {guides.map((g, i) => <div key={i} style={{ position: 'absolute', background: '#f472b6', ...(g.v ? { left: g.at * z, top: -12, bottom: -12, width: 1 } : { top: g.at * z, left: -12, right: -12, height: 1 }) }} />)}
            {lasso && <div style={{ position: 'absolute', left: lasso.x * z, top: lasso.y * z, width: lasso.w * z, height: lasso.h * z, background: 'rgba(56,189,248,.12)', border: '1px solid #38bdf8' }} />}
            {can && bar && (!editing || single?.type === 'table') && <div data-ui style={{ position: 'absolute', left: bar.x * z, top: bar.y * z, width: bar.w * z, height: bar.h * z, transform: `rotate(${single?.rot ?? 0}deg)`, outline: open.length > 1 ? '1px dashed #38bdf8' : undefined }}>
              {HANDLES.filter(([x, y]) => isL || (bar.w * z > 36 || y !== 0 ? true : x !== 0) && ((bar.w * z > 50 || x !== 0) && (bar.h * z > 50 || y !== 0))).map(([hx, hy]) => <span key={`${hx}${hy}`} data-handle={`${hx},${hy}`} onPointerDown={(e) => size(e, hx, hy)} style={{ position: 'absolute', left: `${(hx + 1) * 50}%`, top: `${(hy + 1) * 50}%`, width: 24, height: 24, margin: -12, display: 'grid', placeItems: 'center', pointerEvents: 'auto', cursor: isL ? 'move' : cur(hx, hy), touchAction: 'none' }}><span className={cx('block bg-white shadow', hx && hy ? 'size-2.5 rounded-full' : isL ? 'size-3 rounded-full' : hx ? 'h-4 w-1.5 rounded-full' : 'h-1.5 w-4 rounded-full')} style={{ boxShadow: '0 0 0 1.5px #2563eb' }} /></span>)}
              {single && !isL && <span onPointerDown={rotate} title="Turn" data-handle="turn" style={{ position: 'absolute', left: '50%', bottom: -40, width: 26, height: 26, marginLeft: -13, pointerEvents: 'auto', cursor: 'grab', touchAction: 'none' }} className="grid place-items-center rounded-full bg-white text-azure shadow"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></svg></span>}
              {turn && <span style={{ position: 'absolute', left: '50%', top: '50%', transform: `translate(-50%,-50%) rotate(${-(single?.rot ?? 0)}deg)` }} className="rounded-md bg-night px-2 py-1 text-xs font-semibold text-ice">{turn}</span>}
            </div>}
          </div>
        </div>
      </div>
      {menu && <ContextMenu {...menu} close={() => setMenu(null)} />}
    </div>
  );
}
/** A shape without its words, behind the open text box. */
const ShapeOnly = ({ it, deck }: { it: Item; deck: Deck }) => { const bare = useMemo(() => ({ ...it, text: undefined, hint: undefined }), [it.shape, it.w, it.h]); return <ItemBody it={bare} th={deck.theme} mode="edit" />; };
