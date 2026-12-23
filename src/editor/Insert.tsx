import { BarChart3, ChevronDown, Image, Link2, MoreHorizontal, Network, Shapes, Sigma, Smile, Table2, Type, Vote } from 'lucide-react';
import { useState } from 'react';
import { chartOf, uid } from '../../shared/build';
import { webUrl } from '../../shared/clean';
import { CHARTS, DIAGRAMS, SHAPES, type ChartKind, type DiagramKind, type Item, type ShapeKind } from '../../shared/types';
import { addItems, useDeck } from '../lib/store';
import { ICONS } from '../render/icons';
import { Chart } from '../render/Chart';
import { Diagram } from '../render/Diagram';
import { isLine, shapePath } from '../render/SlideView';
import { toast } from '../ui/toast';
import { ask, MenuItem, Pop, Tool, useClose } from '../ui/ui';
import { addText, pickPicture } from './actions';

export const NAMES: Record<string, string> = { rect: 'Box', round: 'Rounded box', ellipse: 'Circle', triangle: 'Triangle', diamond: 'Diamond', pill: 'Pill', hexagon: 'Hexagon', pentagon: 'Pentagon', star: 'Star', callout: 'Speech bubble', 'arrow-right': 'Arrow right', 'arrow-left': 'Arrow left', 'arrow-up': 'Arrow up', 'arrow-down': 'Arrow down', line: 'Line', 'line-arrow': 'Arrow line', 'line-both': 'Double arrow line', elbow: 'Corner line', column: 'Columns', bar: 'Bars', stacked: 'Stacked bars', area: 'Area', pie: 'Pie', doughnut: 'Ring', scatter: 'Dots', radar: 'Radar', process: 'Steps', timeline: 'Timeline', cycle: 'Cycle', pyramid: 'Pyramid', funnel: 'Funnel', venn: 'Overlap', org: 'Team tree', mindmap: 'Mind map', matrix: 'Four squares' };
export const ShapeIcon = ({ kind, size = 26 }: { kind: ShapeKind; size?: number }) => <svg width={size} height={size} viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinejoin="round" strokeLinecap="round">{isLine(kind) ? kind === 'elbow' ? <path d="M3 5H13V21H23M19 17.5L23 21L19 24.5" /> : <path d={`M3 13H23${kind !== 'line' ? 'M19 9.5L23 13L19 16.5' : ''}${kind === 'line-both' ? 'M7 9.5L3 13L7 16.5' : ''}`} /> : <g transform="translate(3 4)">{shapePath(kind, 20, 18, 0, 5)}</g>}</svg>;

function place(it: Omit<Item, 'id' | 'x' | 'y'>) { const d = useDeck.getState().deck!, n = useDeck.getState().deck!.slides.find((s) => s.id === useDeck.getState().slideId)!.items.filter((x) => x.type === it.type && x.x === Math.round((d.w - it.w) / 2)).length; addItems([{ ...it, id: uid(), mid: uid(), x: Math.round((d.w - it.w) / 2) + (n % 6) * 24, y: Math.round((d.h - it.h) / 2) + (n % 6) * 24 }]); }
const unit = () => { const d = useDeck.getState().deck!; return Math.min(d.w / 1280, d.h / 720); };
export const sampleChart = (kind: ChartKind) => chartOf({ kind, title: '', cats: ['One', 'Two', 'Three', 'Four'], series: kind === 'pie' || kind === 'doughnut' ? [{ name: 'Share', vals: [40, 25, 20, 15] }] : [{ name: 'First', vals: [12, 19, 15, 27] }, { name: 'Second', vals: [8, 14, 21, 18] }] }).chart!;
export const sampleDiagram = (kind: DiagramKind) => ({ kind, nodes: kind === 'org' ? [{ t: 'Lead' }, { t: 'Design', d: 1 }, { t: 'Build', d: 1 }, { t: 'Test', d: 1 }] : kind === 'mindmap' ? ['Main idea', 'One', 'Two', 'Three', 'Four'].map((t) => ({ t })) : kind === 'venn' ? ['One', 'Two', 'Three'].map((t) => ({ t })) : ['First', 'Second', 'Third', 'Fourth'].map((t) => ({ t })) });
export async function addWeb() {
  const u = await ask('Add a video, sound or web page', { label: 'Link', value: '', ok: 'Add', text: 'Paste a YouTube or Vimeo link, a direct link to an mp4 or mp3 file, or any https page that allows being shown inside others.' }); if (!u) return; const src = webUrl(u); if (!src) return toast('That link has to start with https://', 'bad'); const k = unit(), p = new URL(src).pathname;
  if (/\.(mp3|wav|ogg|m4a|aac)$/i.test(p)) return place({ type: 'media', w: 460 * k, h: 60 * k, media: { kind: 'audio', src } }); if (/\.(mp4|webm|mov|m4v)$/i.test(p)) return place({ type: 'media', w: 768 * k, h: 432 * k, media: { kind: 'video', src } }); place({ type: 'embed', w: 768 * k, h: 432 * k, embed: { src } });
}
const addShape = (kind: ShapeKind) => { const k = unit(), l = isLine(kind); place({ type: 'shape', w: (l ? 320 : kind.startsWith('arrow') ? 220 : 220) * k, h: (kind === 'elbow' ? 160 : l ? 24 : kind === 'pill' ? 72 : 160) * k, shape: l ? { kind, fill: 'none', stroke: '@accent', sw: 4 * k } : { kind, fill: '@accent', stroke: 'none', sw: 0, ...(kind === 'round' ? { r: 20 } : {}) } }); };

function Grid({ onPick }: { onPick: (r: number, c: number) => void }) { const [h, setH] = useState([3, 3]), close = useClose(); return <div className="p-2"><p className="mb-2 text-sm font-medium text-ice">{h[1]} × {h[0]}</p><div className="grid grid-cols-8 gap-1" onPointerLeave={() => setH([3, 3])}>{Array.from({ length: 48 }, (_, i) => { const r = Math.floor(i / 8) + 1, c = (i % 8) + 1; return <button key={i} type="button" aria-label={`${c} columns, ${r} rows`} onPointerEnter={() => setH([r, c])} onFocus={() => setH([r, c])} onClick={() => { onPick(r, c); close(); }} className={`size-6 rounded border ${r <= h[0] && c <= h[1] ? 'border-sky bg-sky/35' : 'border-line bg-white/4'}`} />; })}</div></div>; }

export function InsertBar({ small }: { small?: boolean }) {
  const th = useDeck((s) => s.deck!.theme); const ic = 19;
  const icons = <Pop side="top" align="center" className="w-80" button={(p) => <Tool label="Icon" {...p}><Smile size={ic} /></Tool>}><IconGrid onPick={(name) => place({ type: 'icon', w: 140 * unit(), h: 140 * unit(), icon: { name, color: '@accent', sw: 1.75 } })} /></Pop>;
  return (
    <div role="toolbar" aria-label="Add to the slide" className="absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-0.5 rounded-2xl border border-line bg-night-700/95 p-1.5 shadow-float">
      <Tool label="Text (T)" onClick={() => addText()}><Type size={ic} />{!small && 'Text'}</Tool>
      <Pop side="top" align="center" className="w-72" button={(p) => <Tool label="Shape" {...p}><Shapes size={ic} />{!small && <>Shape<ChevronDown size={13} /></>}</Tool>}><div className="grid grid-cols-5 gap-1">{SHAPES.map((k) => <MenuItem key={k} title={NAMES[k]} aria-label={NAMES[k]} className="justify-center" onClick={() => addShape(k)}><ShapeIcon kind={k} /></MenuItem>)}</div></Pop>
      <Tool label="Picture" onClick={() => void pickPicture()}><Image size={ic} />{!small && 'Picture'}</Tool>{!small && icons}<span className="sep" />
      <Pop side="top" align="center" button={(p) => <Tool label="Table" {...p}><Table2 size={ic} /></Tool>}><Grid onPick={(r, c) => { const k = unit(); place({ type: 'table', w: Math.min(1100, 180 * c + 120) * k, h: Math.min(520, 60 * r) * k, table: { head: true, band: true, size: Math.round(20 * k), rows: Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_x, j) => ({ t: i ? '' : `Column ${j + 1}` }))) } }); }} /></Pop>
      <Pop side="top" align="center" className="w-80" button={(p) => <Tool label="Chart" {...p}><BarChart3 size={ic} /></Tool>}><div className="grid grid-cols-3 gap-1">{CHARTS.map((k) => <MenuItem key={k} aria-label={NAMES[k]} className="flex-col gap-1! text-xs!" onClick={() => place({ type: 'chart', w: 720 * unit(), h: 420 * unit(), chart: sampleChart(k) })}><span className="block h-14 w-full"><Chart d={{ ...sampleChart(k), legend: false, values: false, grid: false, cats: ['', '', '', ''] }} w={120} h={76} th={{ ...th, bg: '#18202f', text: '#cbd5e1' }} /></span>{NAMES[k]}</MenuItem>)}</div></Pop>
      <Pop side="top" align="center" className="w-96" button={(p) => <Tool label="Diagram" {...p}><Network size={ic} /></Tool>}><div className="grid grid-cols-3 gap-1">{DIAGRAMS.map((k) => <MenuItem key={k} aria-label={NAMES[k]} className="flex-col gap-1.5! text-xs!" onClick={() => place({ type: 'diagram', w: 960 * unit(), h: 400 * unit(), diagram: sampleDiagram(k) })}><span aria-hidden className="block h-14 w-26 overflow-hidden"><span className="block origin-top-left" style={{ transform: 'scale(.26)', width: 400, height: 215 }}><Diagram d={{ kind: k, nodes: sampleDiagram(k).nodes.map((n) => ({ ...n, t: '' })) }} w={400} h={215} th={{ ...th, bg: '#18202f', surface: '#33425e' }} /></span></span>{NAMES[k]}</MenuItem>)}</div></Pop><span className="sep" />
      <Pop side="top" align="end" button={(p) => <Tool label="More" {...p}><MoreHorizontal size={ic} /></Tool>}>
        <MenuItem onClick={() => place({ type: 'poll', w: 760 * unit(), h: 420 * unit(), poll: { q: 'What do you think?', opts: ['Yes', 'No', 'Not sure'] } })}><Vote size={17} />Live poll</MenuItem>
        <MenuItem onClick={() => place({ type: 'math', w: 520 * unit(), h: 130 * unit(), math: { tex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', size: 44 * unit(), color: '@text' } })}><Sigma size={17} />Formula</MenuItem>
        <MenuItem onClick={() => void addWeb()}><Link2 size={17} />Video, sound or web page</MenuItem>
        {small && <div className="grid grid-cols-6">{['Star', 'Heart', 'Check', 'Lightbulb', 'Rocket', 'Target'].map((n) => { const I = ICONS[n]; return <MenuItem key={n} aria-label={n} className="justify-center" onClick={() => place({ type: 'icon', w: 140 * unit(), h: 140 * unit(), icon: { name: n, color: '@accent', sw: 1.75 } })}><I size={18} /></MenuItem>; })}</div>}
      </Pop>
    </div>
  );
}
export function IconGrid({ onPick }: { onPick: (n: string) => void }) { const [q, setQ] = useState(''); const list = Object.keys(ICONS).filter((n) => n.toLowerCase().includes(q.toLowerCase().replace(/\s/g, ''))); return <div className="p-1"><input className="mini mb-2" placeholder="Search icons" aria-label="Search icons" value={q} autoFocus onChange={(e) => setQ(e.target.value)} /><div className="grid max-h-64 grid-cols-7 gap-0.5 overflow-y-auto">{list.map((n) => { const I = ICONS[n]; return <MenuItem key={n} title={n.replace(/([a-z])([A-Z])/g, '$1 $2')} aria-label={n} className="justify-center px-0!" onClick={() => onPick(n)}><I size={20} /></MenuItem>; })}</div>{!list.length && <p className="p-3 text-sm text-mist">No icon with this name.</p>}</div>; }
