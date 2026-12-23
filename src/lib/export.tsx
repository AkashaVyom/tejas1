import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type Pptx from 'pptxgenjs';
import { outlineLines, plain } from '../../shared/build';
import { fontName, paint, series } from '../../shared/themes';
import type { Deck, Item, ShapeKind, Slide, Theme, Votes } from '../../shared/types';
import { isLine, ItemBody, SlideView } from '../render/SlideView';

type PSlide = ReturnType<Pptx['addSlide']>;
export const fileName = (t: string) => t.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'presentation';
export function download(data: Blob | string, name: string, type = 'text/plain') { const b = typeof data === 'string' ? new Blob([data], { type: `${type};charset=utf-8` }) : data, u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60_000); }
const asData = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b); });
const cache = new Map<string, Promise<string>>();
export const dataUrl = (src: string) => { if (src.startsWith('data:')) return Promise.resolve(src); let p = cache.get(src); if (!p) { p = fetch(src).then((r) => { if (!r.ok) throw new Error('A picture could not be loaded.'); return r.blob(); }).then(asData); p.catch(() => cache.delete(src)); cache.set(src, p); } return p; };

/** The font files needed for these letters, written into CSS so that a picture or a file can carry them. */
async function fontCss(root: Element): Promise<string> {
  const need = new Map<string, Set<number>>(); // family -> letters
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = walk.nextNode(); n; n = walk.nextNode()) { const fam = getComputedStyle(n.parentElement!).fontFamily; for (const f of fam.split(',')) { const k = f.trim().replace(/["']/g, ''); const s = need.get(k) ?? new Set(); for (const c of n.nodeValue ?? '') s.add(c.codePointAt(0)!); need.set(k, s); } }
  const out: Promise<string>[] = [];
  for (const sheet of document.styleSheets) { let rules: CSSRuleList; try { rules = sheet.cssRules; } catch { continue; } for (const r of rules) { if (!(r instanceof CSSFontFaceRule)) continue; const f = r.style.getPropertyValue('font-family').replace(/["']/g, ''), letters = need.get(f); if (!letters) continue;
    const range = r.style.getPropertyValue('unicode-range'); if (range && !range.split(',').some((x) => { const m = /U\+([0-9A-F?]+)(?:-([0-9A-F]+))?/i.exec(x.trim()); if (!m) return true; const a = parseInt(m[1].replace(/\?/g, '0'), 16), b = parseInt(m[2] ?? m[1].replace(/\?/g, 'F'), 16); for (const c of letters) if (c >= a && c <= b && c > 32) return true; return false; })) continue;
    const u = /url\(["']?([^"')]+)/.exec(r.style.getPropertyValue('src'))?.[1]; if (!u) continue; const abs = new URL(u, sheet.href ?? location.href).href; out.push(dataUrl(abs).then((d) => `@font-face{font-family:"${f}";font-weight:${r.style.getPropertyValue('font-weight') || 400};font-style:${r.style.getPropertyValue('font-style') || 'normal'};src:url(${d})${range ? `;unicode-range:${range}` : ''}}`).catch(() => '')); } }
  return (await Promise.all(out)).join('');
}
/** Draw something out of sight, wait until it is complete, and use it. */
async function drawn<T>(node: React.ReactNode, w: number, h: number, use: (el: HTMLElement) => Promise<T>): Promise<T> {
  const host = document.createElement('div'); host.style.cssText = `position:fixed;left:-30000px;top:0;width:${w}px;height:${h}px;pointer-events:none`; document.body.append(host); const root = createRoot(host);
  try {
    flushSync(() => root.render(node)); for (let i = 0; i < 60 && host.querySelector('[data-wait]'); i++) await new Promise((r) => setTimeout(r, 50));
    await document.fonts.ready; await Promise.all([...host.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
    return await use(host);
  } finally { root.unmount(); host.remove(); }
}
async function inlinePictures(el: Element) {
  await Promise.all([...el.querySelectorAll('img')].map(async (i) => { i.setAttribute('src', await dataUrl(i.getAttribute('src')!).catch(() => 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==')); }));
  await Promise.all([...el.querySelectorAll<HTMLElement>('[style*="url("]')].map(async (x) => { const m = /url\("?([^")]+)"?\)/.exec(x.style.backgroundImage); if (m && !m[1].startsWith('data:')) x.style.backgroundImage = x.style.backgroundImage.replace(m[0], `url("${await dataUrl(m[1]).catch(() => 'data:,')}")`); }));
}
async function raster(node: React.ReactNode, w: number, h: number, scale: number, bg?: string): Promise<HTMLCanvasElement> {
  return drawn(node, w, h, async (host) => {
    const css = await fontCss(host), copy = host.cloneNode(true) as HTMLElement; copy.removeAttribute('style'); copy.setAttribute('style', `width:${w}px;height:${h}px`); await inlinePictures(copy);
    const x = new XMLSerializer().serializeToString(copy); const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}"><foreignObject width="${w}" height="${h}"><style xmlns="http://www.w3.org/1999/xhtml">*{-webkit-font-smoothing:antialiased}p{margin:0}${css.replace(/</g, '\\3c ')}</style>${x}</foreignObject></svg>`;
    const img = new Image(); img.width = w * scale; img.height = h * scale; await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error('This slide could not be turned into a picture.')); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; });
    // fonts inside the picture need a moment in some browsers
    if (css) await img.decode().catch(() => {}); if (/^((?!chrome|android).)*safari/i.test(navigator.userAgent)) await new Promise((r) => setTimeout(r, 250));
    const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale); const g = c.getContext('2d')!; if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); } g.drawImage(img, 0, 0, c.width, c.height); return c;
  });
}
const blob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made.'))), type, q));
export const slidePicture = (d: Deck, s: Slide, scale = 2, votes?: Votes) => raster(<SlideView slide={s} deck={d} index={d.slides.indexOf(s)} mode="export" votes={votes} />, d.w, d.h, scale, d.theme.bg);
type Tick = (done: number, all: number) => void;
const shown = (d: Deck) => d.slides.filter((s) => !s.hidden);

export async function savePng(d: Deck, s: Slide) { download(await blob(await slidePicture(d, s), 'image/png'), `${fileName(d.title)} ${d.slides.indexOf(s) + 1}.png`); }
export async function saveAllPng(d: Deck, tick: Tick) { const { default: Zip } = await import('jszip'); const z = new Zip(), list = shown(d); for (const [i, s] of list.entries()) { tick(i, list.length); z.file(`${String(i + 1).padStart(2, '0')}.png`, await blob(await slidePicture(d, s), 'image/png')); } download(await z.generateAsync({ type: 'blob' }), `${fileName(d.title)}.zip`); }
export async function savePdf(d: Deck, tick: Tick, votes?: Votes) {
  const { jsPDF } = await import('jspdf'); const list = shown(d), o = d.w >= d.h ? 'landscape' : 'portrait', pdf = new jsPDF({ orientation: o, unit: 'px', format: [d.w, d.h], hotfixes: ['px_scaling'], compress: true });
  for (const [i, s] of list.entries()) { tick(i, list.length); if (i) pdf.addPage([d.w, d.h], o); pdf.addImage((await slidePicture(d, s, 2, votes)).toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, d.w, d.h); for (const it of s.items) { const l = it.link ?? it.text?.ps.flatMap((p) => p.r).find((r) => r.a)?.a; if (l && !it.hide) { if (l[0] !== '#') pdf.link(it.x, it.y, it.w, it.h, { url: l }); } } }
  pdf.setProperties({ title: d.title, creator: 'Tejas' }); download(pdf.output('blob'), `${fileName(d.title)}.pdf`);
}
export const saveJson = (d: Deck) => download(JSON.stringify(d), `${fileName(d.title)}.tejas.json`, 'application/json');
/** With pictures inside, so the file works anywhere. */
export async function saveFile(d: Deck) { let j = JSON.stringify(d); for (const u of new Set(j.match(/\/api\/files\/[\w-]+\/[\w-]+/g) ?? [])) j = j.replaceAll(u, await dataUrl(u)); download(j, `${fileName(d.title)}.tejas.json`, 'application/json'); }
export function saveMarkdown(d: Deck) { download(shown(d).map((s) => { const t = s.items.find((i) => i.role === 'title' && !i.hint); const rest = s.items.filter((i) => i !== t && !i.hint && i.text && i.name !== 'Decoration').flatMap((i) => outlineLines(i.text)); const tb = s.items.filter((i) => i.table).map((i) => i.table!.rows.map((r, k) => `| ${r.map((c) => c.t).join(' | ')} |${k ? '' : `\n|${' --- |'.repeat(r.length)}`}`).join('\n')); return [`## ${plain(t?.text).replace(/\n/g, ' ') || 'Slide'}`, rest.join('\n'), ...tb, s.notes && `Notes: ${s.notes}`].filter(Boolean).join('\n\n'); }).join('\n\n') + '\n', `${fileName(d.title)}.md`, 'text/markdown'); }

export async function saveHtml(d: Deck, tick: Tick) {
  const list = shown(d), parts: string[] = [], css = new Set<string>();
  for (const [i, s] of list.entries()) { tick(i, list.length); await drawn(<SlideView slide={s} deck={d} index={d.slides.indexOf(s)} mode="export" />, d.w, d.h, async (h) => { for (const f of (await fontCss(h)).split('@font-face').filter(Boolean)) css.add(`@font-face${f}`); const c = h.cloneNode(true) as HTMLElement; await inlinePictures(c); parts.push(`<section>${c.innerHTML}</section>`); }); }
  const t = d.title.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  download(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t}</title><style>${[...css].join('').replace(/<\//g, '<\\/')}html,body{margin:0;height:100%;background:#000;overflow:hidden}p{margin:0}section{position:absolute;left:50%;top:50%;width:${d.w}px;height:${d.h}px;transform-origin:0 0;display:none}section.on{display:block}</style><body>${parts.join('')}<script>const s=[...document.querySelectorAll('section')];let i=Math.min(s.length-1,Math.max(0,(+location.hash.slice(1)||1)-1));function f(){const k=Math.min(innerWidth/${d.w},innerHeight/${d.h});s.forEach((x,n)=>{x.className=n===i?'on':'';x.style.transform='scale('+k+') translate(-50%,-50%)'});history.replaceState(0,'','#'+(i+1))}function go(d){i=Math.min(s.length-1,Math.max(0,i+d));f()}addEventListener('resize',f);addEventListener('keydown',e=>{if(['ArrowRight',' ','PageDown','Enter'].includes(e.key))go(1);if(['ArrowLeft','PageUp','Backspace'].includes(e.key))go(-1)});addEventListener('click',e=>{if(!e.target.closest('a'))go(e.clientX<innerWidth*.25?-1:1)});f()</script></body></html>`, `${fileName(d.title)}.html`, 'text/html');
}

/* ---- PowerPoint: texts, shapes, tables and charts stay editable ---- */
const PPT: Partial<Record<ShapeKind, string>> = { rect: 'rect', round: 'roundRect', pill: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', diamond: 'diamond', hexagon: 'hexagon', pentagon: 'pentagon', star: 'star5', callout: 'wedgeRoundRectCallout', 'arrow-right': 'rightArrow', 'arrow-left': 'leftArrow', 'arrow-up': 'upArrow', 'arrow-down': 'downArrow', line: 'line', 'line-arrow': 'line', 'line-both': 'line' };
export async function pptxBlob(d: Deck, tick: Tick = () => {}): Promise<Blob> {
  const { default: P } = await import('pptxgenjs'); const x = new P(), I = d.w / 13.333, u = (n: number) => +(n / I).toFixed(4), pt = (px: number) => +((px / I) * 72).toFixed(1), th: Theme = d.theme;
  x.title = d.title; x.company = 'AkashaVyom Labs'; x.defineLayout({ name: 'T', width: 13.333, height: u(d.h) }); x.layout = 'T'; x.theme = { headFontFace: th.head, bodyFontFace: th.body };
  const hex = (c: string | undefined) => paint(c, th).replace('#', '').slice(0, 6), clear = (c?: string) => { const p = paint(c, th); return p.length === 9 ? Math.round(100 - (parseInt(p.slice(7), 16) / 255) * 100) : 0; };
  const runs = (it: Item) => { const t = it.text!; return t.ps.flatMap((p) => { const rs = p.r.length ? p.r : [{ t: '' }]; return rs.map((r, i) => ({ text: r.t, options: { bold: !!(r.b || t.b), italic: !!(r.i || t.i), underline: r.u || t.u ? { style: 'sng' as const } : undefined, strike: r.s || t.s ? ('sngStrike' as const) : undefined, color: hex(r.c ?? t.color), fontSize: pt(r.z ?? t.size), fontFace: fontName(r.f ?? t.font, th), subscript: r.v === 'sub', superscript: r.v === 'sup', charSpacing: t.ls ? pt(t.ls) : undefined, ...(r.a?.startsWith('http') || r.a?.startsWith('mailto') ? { hyperlink: { url: r.a } } : {}), ...(i === 0 ? { align: p.al ?? t.al ?? ('left' as const), indentLevel: p.d ?? 0, ...(p.l ? { bullet: p.l === 'n' ? { type: 'number' as const, indent: pt(t.size * 1.35) } : { indent: pt(t.size * 1.35) } } : {}) } : {}), breakLine: i === rs.length - 1 } })); }); };
  const pic = async (s: PSlide, it: Item) => { const c = await raster(<div style={{ position: 'relative', width: it.w, height: it.h }}><ItemBody it={it} th={th} mode="export" /></div>, it.w, it.h, 2); s.addImage({ data: c.toDataURL('image/png'), x: u(it.x), y: u(it.y), w: u(it.w), h: u(it.h), rotate: ((it.rot ?? 0) + 360) % 360, altText: it.alt ?? it.name }); };
  for (const [n, sl] of d.slides.entries()) {
    tick(n, d.slides.length); const s = x.addSlide(); if (sl.hidden) s.hidden = true; if (sl.notes) s.addNotes(sl.notes);
    const b = sl.bg; if (!b || (b.type === 'color')) s.background = { color: hex(b?.color ?? '@bg') }; else s.background = { data: (await slidePicture(d, { ...sl, items: [], layout: 'title' }, 1.5)).toDataURL('image/png') };
    const f = d.footer, bare = sl.layout === 'title' || sl.layout === 'section';
    if (!bare) { const y = u(d.h - 46 * (d.h / 720)), o = { h: 0.3, y, fontSize: 11, color: hex('@muted'), fontFace: th.body, margin: 0 }; const left = [f.text, f.date && new Date().toLocaleDateString()].filter(Boolean).join('   '); if (left) s.addText(left, { ...o, x: u(80), w: 7 }); if (f.number) s.slideNumber = { x: 12, y, w: 0.85, h: 0.3, fontSize: 11, color: hex('@muted'), fontFace: th.body, align: 'right', margin: 0 } as never; if (f.logo) s.addImage({ data: await dataUrl(f.logo), x: 11.2, y: 0.28, w: 1.65, h: 0.42, sizing: { type: 'contain', w: 1.65, h: 0.42 } }); }
    for (const it of sl.items) {
      if (it.hide || it.hint) continue; const box = { x: u(it.x), y: u(it.y), w: u(it.w), h: u(it.h), rotate: ((it.rot ?? 0) + 360) % 360, flipH: !!it.flipX, flipV: !!it.flipY, objectName: it.name || undefined, ...(it.shadow ? { shadow: { type: 'outer' as const, blur: 12, offset: 6, angle: 90, color: '020610', opacity: 0.3 } } : {}) }; const op = Math.round((1 - (it.op ?? 1)) * 100); const hyper = it.link && it.link[0] !== '#' ? { hyperlink: { url: it.link } } : {};
      if (it.type === 'text') { const t = it.text!; s.addText(runs(it), { ...box, margin: pt(t.pad ?? 0), valign: t.va ?? 'top', lineSpacingMultiple: +((t.lh ?? 1.35) / 1.2).toFixed(2), wrap: true, transparency: op, ...hyper }); }
      else if (it.type === 'shape') {
        const q = it.shape!, line = isLine(q.kind); if (q.kind === 'elbow') { await pic(s, it); continue; }
        const o = { ...box, ...(line ? { y: u(it.y + it.h / 2), h: 0 } : {}), fill: line || q.fill === 'none' ? undefined : { color: hex(q.fill), transparency: Math.max(op, clear(q.fill)) }, line: line || (q.stroke !== 'none' && q.sw) ? { color: hex(q.stroke === 'none' ? q.fill : q.stroke), width: pt(q.sw || 3), dashType: q.dash ? ('dash' as const) : undefined, ...(q.kind === 'line-arrow' || q.kind === 'line-both' ? { endArrowType: 'triangle' as const } : {}), ...(q.kind === 'line-both' ? { beginArrowType: 'triangle' as const } : {}) } : undefined, ...(q.kind === 'round' ? { rectRadius: u(Math.min(q.r ?? 16, it.w / 2, it.h / 2)) } : q.kind === 'pill' ? { rectRadius: u(Math.min(it.w, it.h) / 2) } : {}) };
        const kind = (PPT[q.kind] ?? 'rect') as never; if (it.text && plain(it.text)) s.addText(runs(it), { ...o, shape: kind, margin: pt(10), valign: it.text.va ?? 'middle', ...hyper }); else s.addShape(kind, { ...o, ...hyper });
      } else if (it.type === 'image') {
        const m = it.image!; if (!m.src) continue; if (m.r || m.bright !== undefined || m.contrast !== undefined || (m.fit === 'cover')) await pic(s, it); else { const data = await dataUrl(m.src), im = new Image(); im.src = data; await im.decode().catch(() => {}); const k = Math.min(it.w / (im.naturalWidth || it.w), it.h / (im.naturalHeight || it.h)), w = (im.naturalWidth || it.w) * k, h = (im.naturalHeight || it.h) * k; if (/^data:image\/(webp|avif)/.test(data)) await pic(s, it); else s.addImage({ ...box, data, x: u(it.x + (it.w - w) / 2), y: u(it.y + (it.h - h) / 2), w: u(w), h: u(h), altText: it.alt, transparency: op, ...hyper }); }
      } else if (it.type === 'table') { const t = it.table!, sum = t.cols?.reduce((a, c) => a + c, 0); s.addTable(t.rows.map((r, i) => r.map((c) => { const h = t.head && i === 0; const bg = c.bg ?? (h ? '@accent' : t.band && i % 2 === (t.head ? 0 : 1) ? '@surface' : undefined); return { text: c.t, options: { bold: h || c.b, align: (c.al ?? 'left') as never, valign: 'middle' as const, color: c.c ? hex(c.c) : h ? (paint(bg, th) === th.accent && th.dark ? '080B12' : 'FFFFFF') : hex('@text'), ...(bg ? { fill: { color: hex(bg) } } : {}) } }; })), { x: box.x, y: box.y, w: box.w, colW: t.cols ? t.cols.map((c) => (c / sum!) * box.w) : undefined, rowH: box.h / t.rows.length, fontSize: pt(t.size), fontFace: th.body, border: { type: 'solid', pt: 0.75, color: th.dark ? '3A4660' : 'CBD5E1' } }); }
      else if (it.type === 'chart') {
        const c = it.chart!, C = x.ChartType, round = c.kind === 'pie' || c.kind === 'doughnut', types = { column: C.bar, bar: C.bar, stacked: C.bar, line: C.line, area: C.area, pie: C.pie, doughnut: C.doughnut, radar: C.radar, scatter: C.line } as const; if (!c.series.length || !c.cats.length) { await pic(s, it); continue; }
        s.addChart(types[c.kind], (round ? c.series.slice(0, 1) : c.series).map((q) => ({ name: q.name, labels: c.cats, values: q.vals })), { x: box.x, y: box.y, w: box.w, h: box.h, barDir: c.kind === 'column' ? 'col' : 'bar', barGrouping: c.kind === 'stacked' ? 'stacked' : 'clustered', chartColors: round ? c.cats.map((_, i) => hex(series[i % series.length])) : c.series.map((q) => hex(q.color)), showTitle: !!c.title, title: c.title, titleColor: hex('@heading'), titleFontFace: th.head, titleFontSize: 14, showLegend: c.legend, legendPos: 'b', legendColor: hex('@text'), showValue: c.values && !round, showPercent: c.values && round, dataLabelColor: round ? 'FFFFFF' : hex('@text'), catAxisLabelColor: hex('@muted'), valAxisLabelColor: hex('@muted'), valGridLine: c.grid ? { color: th.dark ? '2C374D' : 'E2E8F0', size: 0.75 } : { style: 'none' }, ...(c.kind === 'scatter' ? { lineSize: 0 } : {}) });
      } else if (it.type === 'media' && it.media!.src) s.addText([{ text: it.media!.kind === 'video' ? 'Play video' : 'Play sound', options: { hyperlink: { url: it.media!.src } } }], { ...box, align: 'center', valign: 'middle', fill: { color: hex('@surface') } });
      else if (it.type === 'embed' && it.embed!.src) s.addText([{ text: it.embed!.src, options: { hyperlink: { url: it.embed!.src } } }], { ...box, align: 'center', valign: 'middle', fill: { color: hex('@surface') } });
      else await pic(s, it);
    }
  }
  return (await x.write({ outputType: 'blob' })) as Blob;
}
export async function savePptx(d: Deck, tick: Tick) { download(await pptxBlob(d, tick), `${fileName(d.title)}.pptx`); }
