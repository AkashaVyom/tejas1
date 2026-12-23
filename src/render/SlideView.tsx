import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { onColor, paint } from '../../shared/themes';
import type { Bg, Deck, Footer, Item, ShapeKind, Slide, Theme, Votes } from '../../shared/types';
import { Chart } from './Chart';
import { Diagram } from './Diagram';
import { ICONS } from './icons';
import { fontStack, TextView } from './Text';

export type Mode = 'edit' | 'thumb' | 'show' | 'export';
type Frame = Pick<Deck, 'w' | 'h' | 'theme' | 'footer'>;

export function bgStyle(b: Bg | undefined, th: Theme): CSSProperties {
  if (!b) return { background: th.bg };
  if (b.type === 'gradient') return { background: `linear-gradient(${b.angle}deg, ${paint(b.from, th)}, ${paint(b.to, th)})` };
  if (b.type === 'image') return b.src ? { backgroundColor: th.bg, backgroundImage: `linear-gradient(rgba(0,0,0,${b.dim ?? 0}),rgba(0,0,0,${b.dim ?? 0})),url("${b.src}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : { background: th.bg };
  return { background: b.color === 'none' ? th.bg : paint(b.color, th) };
}

const poly = (pts: number[][]) => pts.map((p) => p.join()).join(' ');
/** The outline of a shape inside w × h, already leaving room for its border. */
export function shapePath(kind: ShapeKind, w: number, h: number, sw: number, r = 16): ReactNode {
  const p = sw / 2, W = Math.max(1, w - sw), H = Math.max(1, h - sw), P = (a: number[][]) => <polygon points={poly(a.map(([x, y]) => [p + x * W, p + y * H]))} strokeLinejoin="round" />;
  switch (kind) {
    case 'round': return <rect x={p} y={p} width={W} height={H} rx={Math.min(r, W / 2, H / 2)} />;
    case 'pill': return <rect x={p} y={p} width={W} height={H} rx={Math.min(W, H) / 2} />;
    case 'ellipse': return <ellipse cx={w / 2} cy={h / 2} rx={W / 2} ry={H / 2} />;
    case 'triangle': return P([[0.5, 0], [1, 1], [0, 1]]);
    case 'diamond': return P([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]);
    case 'hexagon': return P([[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]]);
    case 'pentagon': return P([[0.5, 0], [1, 0.38], [0.81, 1], [0.19, 1], [0, 0.38]]);
    case 'star': return P(Array.from({ length: 10 }, (_, i) => { const a = (Math.PI * i) / 5 - Math.PI / 2, q = i % 2 ? 0.2 : 0.5; return [0.5 + q * Math.cos(a), 0.5 + q * Math.sin(a)]; }));
    case 'callout': return <path strokeLinejoin="round" d={(() => { const q = Math.min(r, W / 3, H / 4), b = p + H * 0.8, R = p + W; return `M${p + q} ${p}H${R - q}Q${R} ${p} ${R} ${p + q}V${b - q}Q${R} ${b} ${R - q} ${b}H${p + W * 0.4}L${p + W * 0.2} ${p + H}L${p + W * 0.24} ${b}H${p + q}Q${p} ${b} ${p} ${b - q}V${p + q}Q${p} ${p} ${p + q} ${p}Z`; })()} />;
    case 'arrow-right': return P([[0, 0.28], [0.62, 0.28], [0.62, 0], [1, 0.5], [0.62, 1], [0.62, 0.72], [0, 0.72]]);
    case 'arrow-left': return P([[1, 0.28], [0.38, 0.28], [0.38, 0], [0, 0.5], [0.38, 1], [0.38, 0.72], [1, 0.72]]);
    case 'arrow-up': return P([[0.28, 1], [0.28, 0.38], [0, 0.38], [0.5, 0], [1, 0.38], [0.72, 0.38], [0.72, 1]]);
    case 'arrow-down': return P([[0.28, 0], [0.28, 0.62], [0, 0.62], [0.5, 1], [1, 0.62], [0.72, 0.62], [0.72, 0]]);
    default: return <rect x={p} y={p} width={W} height={H} />;
  }
}
export const isLine = (k?: ShapeKind) => k === 'line' || k === 'line-arrow' || k === 'line-both' || k === 'elbow';
function Shape({ it, th }: { it: Item; th: Theme }) {
  const s = it.shape!, stroke = paint(s.stroke, th), { w, h } = it;
  if (isLine(s.kind)) {
    const sw = s.sw || 3, c = s.stroke === 'none' ? paint(s.fill, th) : stroke, a = sw * 2.2 + 6, y = h / 2, head = (x: number, yy: number, d: number) => <path d={`M${x - d * a} ${yy - a * 0.62}L${x} ${yy}L${x - d * a} ${yy + a * 0.62}`} fill="none" />;
    return <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${w} ${h}`} width="100%" height="100%" preserveAspectRatio="none" style={{ display: 'block', overflow: 'visible' }}><g stroke={c} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none" ><path strokeDasharray={s.dash ? `${sw * 3} ${sw * 2.6}` : undefined} d={s.kind === 'elbow' ? `M${sw / 2} ${sw / 2}H${w / 2}V${h - sw / 2}H${w - sw / 2}` : `M${sw / 2} ${y}H${w - sw / 2}`} />{s.kind === 'elbow' ? head(w - sw / 2, h - sw / 2, 1) : s.kind !== 'line' && head(w - sw / 2, y, 1)}{s.kind === 'line-both' && head(sw / 2, y, -1)}</g></svg>;
  }
  const sw = s.stroke === 'none' ? 0 : s.sw;
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${w} ${h}`} width="100%" height="100%" preserveAspectRatio="none" style={{ display: 'block', overflow: 'visible' }}><g fill={paint(s.fill, th)} stroke={sw ? stroke : 'none'} strokeWidth={sw} strokeDasharray={s.dash ? `${sw * 3} ${sw * 2}` : undefined}>{shapePath(s.kind, w, h, sw, s.r)}</g></svg>;
}
export function Table({ it, th, cell }: { it: Item; th: Theme; cell?: (r: number, c: number) => ReactNode }) {
  const t = it.table!, line = th.dark ? 'rgba(255,255,255,.14)' : 'rgba(15,23,42,.13)', sum = t.cols?.reduce((a, b) => a + b, 0);
  return <table style={{ width: '100%', height: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', fontFamily: fontStack(th.body), fontSize: t.size, lineHeight: 1.3, color: th.text }}>
    {t.cols && <colgroup>{t.cols.map((c, i) => <col key={i} style={{ width: `${(c / sum!) * 100}%` }} />)}</colgroup>}
    <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, k) => { const head = t.head && i === 0, bg = c.bg ? paint(c.bg, th) : head ? th.accent : t.band && i % 2 === (t.head ? 0 : 1) ? th.surface : 'transparent'; return <td key={k} style={{ border: `1px solid ${line}`, padding: `${t.size * 0.35}px ${t.size * 0.6}px`, textAlign: c.al ?? 'left', verticalAlign: 'middle', background: bg, color: c.c ? paint(c.c, th) : head && !c.bg ? onColor(th.accent) : undefined, fontWeight: head || c.b ? 600 : 400, overflowWrap: 'break-word', whiteSpace: 'pre-wrap', overflow: 'hidden' }}>{cell ? cell(i, k) : c.t}</td>; })}</tr>)}</tbody>
  </table>;
}
let tex: Promise<typeof import('katex')['default']> | null = null;
export const loadTex = () => (tex ??= import('katex').then((m) => m.default));
export const texHtml = async (t: string) => { try { return (await loadTex()).renderToString(t || '\\;', { output: 'mathml', throwOnError: false, displayMode: true, trust: false, maxExpand: 200, maxSize: 20 }); } catch { return ''; } };
function MathView({ it, th }: { it: Item; th: Theme }) {
  const [html, setHtml] = useState(''); const t = it.math!.tex; useEffect(() => { let on = true; void texHtml(t).then((h) => on && setHtml(h)); return () => { on = false; }; }, [t]);
  return <div data-wait={html ? undefined : ''} style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: it.math!.size, color: paint(it.math!.color, th) }} dangerouslySetInnerHTML={{ __html: html }} />;
}
const youtube = (s: string) => /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(s)?.[1];
const vimeo = (s: string) => /vimeo\.com\/(\d+)/.exec(s)?.[1];
export const embedSrc = (s: string) => { const y = youtube(s), v = vimeo(s); return y ? `https://www.youtube-nocookie.com/embed/${y}` : v ? `https://player.vimeo.com/video/${v}` : s; };
const Placeholder = ({ th, label, w }: { th: Theme; label: string; w: number }) => <div style={{ width: '100%', height: '100%', borderRadius: 14, background: th.surface, color: th.muted, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: fontStack(th.body), fontSize: Math.min(22, w / 14), textAlign: 'center', padding: 16, boxSizing: 'border-box', overflow: 'hidden', overflowWrap: 'anywhere' }}>{label}</div>;
export function PollView({ it, th, votes, note }: { it: Item; th: Theme; votes?: number[]; note?: string }) {
  const p = it.poll!, sum = votes?.reduce((a, b) => a + b, 0) ?? 0, k = Math.min(it.w / 640, it.h / 400), best = Math.max(1, ...(votes ?? []));
  return <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', gap: 14 * k, fontFamily: fontStack(th.body), color: th.text, justifyContent: 'center' }}>
    <div style={{ fontFamily: fontStack(th.head), fontWeight: 700, fontSize: 32 * k, lineHeight: 1.2, color: th.heading }}>{p.q || 'Your question'}</div>
    {p.opts.map((o, i) => { const v = votes?.[i] ?? 0; return <div key={i} style={{ position: 'relative', borderRadius: 12 * k, background: th.surface, overflow: 'hidden', padding: `${11 * k}px ${18 * k}px`, fontSize: 22 * k, display: 'flex', justifyContent: 'space-between', gap: 12 }}><div style={{ position: 'absolute', inset: 0, width: `${sum ? (v / best) * 100 : 0}%`, background: paint(['@accent', '@accent2', '@accent3'][i % 3], th), opacity: 0.45, transition: 'width .5s' }} /><span style={{ position: 'relative', overflowWrap: 'anywhere' }}>{o}</span>{sum > 0 && <b style={{ position: 'relative' }}>{Math.round((v / sum) * 100)}%</b>}</div>; })}
    <div style={{ fontSize: 16 * k, color: th.muted }}>{sum ? `${sum} ${sum === 1 ? 'vote' : 'votes'}` : (note ?? 'Present live to collect votes from phones')}</div>
  </div>;
}

export const ItemBody = memo(function ItemBody({ it, th, mode, votes }: { it: Item; th: Theme; mode: Mode; votes?: number[] }) {
  const text = it.text && (!it.hint || mode === 'edit') ? it.text : undefined, fill = { position: 'absolute', inset: 0 } as const;
  switch (it.type) {
    case 'text': return text ? <div style={{ height: '100%', opacity: it.hint ? 0.42 : undefined }}><TextView text={text} th={th} links={mode === 'show' || mode === 'export'} /></div> : null;
    case 'shape': if (it.hint && mode !== 'edit') return null; return <>{<Shape it={it} th={th} />}{text && <div style={{ ...fill, padding: it.shape!.kind === 'triangle' ? '30% 18% 4%' : it.shape!.kind === 'callout' ? '10px 14px 21%' : 10, boxSizing: 'border-box' }}><TextView text={text} th={th} links={mode === 'show'} /></div>}</>;
    case 'image': { const m = it.image!; return m.src ? <img src={m.src} alt={it.alt ?? ''} draggable={false} style={{ display: 'block', width: '100%', height: '100%', objectFit: m.fit, objectPosition: `${m.px ?? 50}% ${m.py ?? 50}%`, borderRadius: m.r, filter: m.bright !== undefined || m.contrast !== undefined ? `brightness(${m.bright ?? 100}%) contrast(${m.contrast ?? 100}%)` : undefined }} /> : <Placeholder th={th} label="Picture is missing" w={it.w} />; }
    case 'icon': { const I = ICONS[it.icon!.name] ?? ICONS.Star; return <I style={{ width: '100%', height: '100%', display: 'block' }} color={paint(it.icon!.color, th)} strokeWidth={it.icon!.sw} />; }
    case 'table': return <Table it={it} th={th} />;
    case 'chart': return <Chart d={it.chart!} w={it.w} h={it.h} th={th} />;
    case 'diagram': return <Diagram d={it.diagram!} w={it.w} h={it.h} th={th} />;
    case 'math': return <MathView it={it} th={th} />;
    case 'poll': return <PollView it={it} th={th} votes={votes} />;
    case 'media': { const m = it.media!; if (!m.src) return <Placeholder th={th} label={`Add a ${m.kind} link`} w={it.w} />; if (mode === 'export' || mode === 'thumb') return <Placeholder th={th} label={m.kind === 'video' ? '▶ Video' : '♪ Sound'} w={it.w} />; return m.kind === 'audio' ? <audio src={m.src} controls autoPlay={mode === 'show' && m.auto} loop={m.loop} style={{ width: '100%', height: '100%' }} /> : <video src={m.src} controls playsInline preload="metadata" autoPlay={mode === 'show' && m.auto} loop={m.loop} style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000', borderRadius: 12 }} />; }
    case 'embed': { const s = it.embed!.src; if (!s || mode !== 'show') return <Placeholder th={th} label={s ? `${youtube(s) || vimeo(s) ? '▶ ' : ''}${new URL(s).host.replace('www.', '')}` : 'Add a link'} w={it.w} />; if (new URL(s).host === location.host) return <Placeholder th={th} label="This link cannot be shown here" w={it.w} />; return <iframe src={embedSrc(s)} title={it.name || 'Embedded page'} sandbox="allow-scripts allow-same-origin allow-popups allow-presentation allow-forms" allow="fullscreen; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" style={{ width: '100%', height: '100%', border: 0, borderRadius: 12, background: '#fff' }} />; }
  }
}, (a, b) => a.it === b.it && a.th === b.th && a.mode === b.mode && a.votes === b.votes);

export const itemStyle = (it: Item): CSSProperties => ({ position: 'absolute', left: it.x, top: it.y, width: it.w, height: it.h, opacity: it.op, transform: [it.rot ? `rotate(${it.rot}deg)` : '', it.flipX ? 'scaleX(-1)' : '', it.flipY ? 'scaleY(-1)' : ''].join(' ').trim() || undefined, filter: it.shadow ? 'drop-shadow(0 8px 18px rgba(2,6,16,.32))' : undefined });
function FooterView({ f, th, w, h, index }: { f: Footer; th: Theme; w: number; h: number; index: number }) {
  const k = Math.min(w / 1280, h / 720), s: CSSProperties = { position: 'absolute', bottom: 24 * k, fontFamily: fontStack(th.body), fontSize: 15 * k, color: th.muted, lineHeight: 1.2 };
  const left = [f.text, f.date && new Date().toLocaleDateString()].filter(Boolean).join('   ');
  return <>{left && <div style={{ ...s, left: 80 * k, maxWidth: '60%' }}>{left}</div>}{f.number && <div style={{ ...s, right: 48 * k }}>{index + 1}</div>}{f.logo && <img src={f.logo} alt="" style={{ position: 'absolute', top: 28 * k, right: 48 * k, height: 40 * k, maxWidth: 200 * k, objectFit: 'contain' }} />}</>;
}
/** A slide at its real size. Used everywhere, so what you edit is what you present and export. */
export const SlideView = memo(function SlideView({ slide, deck, index, mode = 'thumb', hidden, votes, body, children }: { slide: Slide; deck: Frame; index: number; mode?: Mode; hidden?: Set<string>; votes?: Votes; body?: (it: Item) => ReactNode | undefined; children?: ReactNode }) {
  const th = deck.theme, bare = slide.layout === 'title' || slide.layout === 'section';
  const click = (it: Item) => { if (mode !== 'show' || !it.link) return undefined; const l = it.link; return (e: React.MouseEvent) => { e.stopPropagation(); if (l[0] === '#') dispatchEvent(new CustomEvent('tejas-go', { detail: l.slice(1) })); else window.open(l, '_blank', 'noopener,noreferrer'); }; };
  return (
    <div data-slide={slide.id} style={{ position: 'relative', width: deck.w, height: deck.h, overflow: mode === 'edit' ? 'visible' : 'hidden', isolation: 'isolate', textAlign: 'left' }}>
      <div style={{ position: 'absolute', inset: 0, ...bgStyle(slide.bg, th) }} />
      {!bare && <FooterView f={deck.footer} th={th} w={deck.w} h={deck.h} index={index} />}
      {slide.items.map((it) => it.hide || (it.hint && mode !== 'edit') ? null : <div key={it.id} data-id={it.id} onClick={click(it)} style={{ ...itemStyle(it), visibility: hidden?.has(it.id) ? 'hidden' : undefined, cursor: mode === 'show' && it.link ? 'pointer' : undefined }}>{body?.(it) ?? <ItemBody it={it} th={th} mode={mode} votes={votes?.[it.id]} />}</div>)}
      {children}
    </div>
  );
});
/** Shows something of a fixed size scaled to the width it gets. */
export function Fit({ w, h, children, className, by = 'width' }: { w: number; h: number; children: ReactNode; className?: string; by?: 'width' | 'both' }) {
  const ref = useRef<HTMLDivElement>(null), [k, setK] = useState(0);
  useLayoutEffect(() => { const el = ref.current!; const f = () => setK(by === 'width' ? el.clientWidth / w : Math.min(el.clientWidth / w, el.clientHeight / h)); f(); const o = new ResizeObserver(f); o.observe(el); return () => o.disconnect(); }, [w, h, by]);
  return <div ref={ref} className={className} style={by === 'width' ? { width: '100%', aspectRatio: `${w}/${h}`, overflow: 'hidden', position: 'relative' } : { width: '100%', height: '100%', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>{k > 0 && <div style={{ width: w * k, height: h * k, position: by === 'width' ? 'absolute' : 'relative', top: 0, left: 0 }}><div style={{ width: w, height: h, transform: `scale(${k})`, transformOrigin: '0 0' }}>{children}</div></div>}</div>;
}
