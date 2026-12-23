import { Check, ThumbsUp, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Question } from '../../shared/types';
import { cx, Empty, Tool } from '../ui/ui';

export const EMOJI = ['👏', '❤️', '😂', '🎉', '👍', '🤔'];
/** Reactions that float up over the slide. */
export function Floating({ on }: { on: (f: (e: string) => void) => () => void }) {
  const [list, setList] = useState<{ id: number; e: string; x: number; s: number }[]>([]), n = useRef(0);
  useEffect(() => on((e) => { const id = ++n.current; setList((l) => [...l.slice(-30), { id, e, x: 4 + Math.random() * 20, s: Math.random() * 60 - 30 }]); setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 2700); }), []);
  return <div aria-hidden className="pointer-events-none absolute inset-0 z-30 overflow-hidden">{list.map((x) => <span key={x.id} className="float-up absolute bottom-6 text-5xl" style={{ right: `${x.x}%`, ['--sway' as string]: `${x.s}px` }}>{x.e}</span>)}</div>;
}
export function Qr({ text, size }: { text: string; size: number }) { const [svg, setSvg] = useState(''); useEffect(() => { let on = true; void import('qrcode').then((q) => q.toString(text, { type: 'svg', margin: 1, color: { dark: '#080b12', light: '#ffffff' } })).then((s) => on && setSvg(s)); return () => { on = false; }; }, [text]); return <div role="img" aria-label="QR code to join" style={{ width: size, height: size }} className="overflow-hidden rounded-xl bg-white [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />; }
export function Questions({ list, up, done, del, voted }: { list: Question[]; up?: (id: string) => void; done?: (id: string) => void; del?: (id: string) => void; voted?: Set<string> }) {
  const open = [...list].sort((a, b) => Number(a.done) - Number(b.done) || b.votes - a.votes || a.at - b.at); if (!open.length) return <Empty title="No questions yet">{up ? 'Ask the first one.' : 'Questions from the audience show up here.'}</Empty>;
  return <ul className="space-y-2">{open.map((q) => <li key={q.id} className={cx('flex items-start gap-2 rounded-xl border border-line bg-night-800 p-3', q.done && 'opacity-50')}><div className="min-w-0 flex-1"><p className="text-sm leading-relaxed break-words text-ice">{q.text}</p><p className="mt-0.5 text-xs text-mist">{q.name || 'Anonymous'}</p></div>{up ? <Tool label="I want to know this too" on={voted?.has(q.id)} onClick={() => up(q.id)}><ThumbsUp size={15} />{q.votes || ''}</Tool> : <span className="flex items-center gap-1 px-1 pt-2 text-sm text-mist"><ThumbsUp size={14} />{q.votes}</span>}{done && <Tool label={q.done ? 'Open again' : 'Answered'} onClick={() => done(q.id)}><Check size={16} /></Tool>}{del && <Tool label="Delete question" onClick={() => del(q.id)}><Trash2 size={15} /></Tool>}</li>)}</ul>;
}
export const clock = (s: number) => `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(s >= 3600 ? 2 : 1, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export function useAwake() { useEffect(() => { let l: WakeLockSentinel | null = null, on = true; const get = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((x) => { if (on) l = x; else void x.release(); }).catch(() => {}); }; get(); document.addEventListener('visibilitychange', get); return () => { on = false; document.removeEventListener('visibilitychange', get); void l?.release(); }; }, []); }
