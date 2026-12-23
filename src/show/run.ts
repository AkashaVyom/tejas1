import { create } from 'zustand';
import type { LiveState } from '../../shared/types';
import { quiet, steered, useDeck } from '../lib/store';
import { groups } from './steps';

type Mask = '' | 'black' | 'white';
/** Where the presentation is. The big screen, the presenter window and the phone remote all share this. */
export const useRun = create<{ slide: string; step: number; mask: Mask; ended: boolean }>(() => ({ slide: '', step: 0, mask: '', ended: false }));
const slides = () => useDeck.getState().deck?.slides.filter((s) => !s.hidden) ?? [];
let ch: BroadcastChannel | null = null;
type Msg = { t: 'at'; slide: string; step: number; mask: Mask } | { t: 'where' } | { t: 'end' };
function set(p: Partial<{ slide: string; step: number; mask: Mask }>, share = true) {
  useRun.setState({ ...p, ended: false }); if (!share) return; const s = useRun.getState(); ch?.postMessage({ t: 'at', slide: s.slide, step: s.step, mask: s.mask } satisfies Msg);
  if (useDeck.getState().live) quiet({ t: 'live', a: 'go', slide: s.slide, step: s.step, mask: s.mask });
}
export function joinRun(id: string, main: boolean, onEnd: () => void) {
  ch = new BroadcastChannel(`tejas-show-${id}`); const mine = ch;
  mine.onmessage = (e: MessageEvent<Msg>) => { const m = e.data; if (m.t === 'at') set(m, false); else if (m.t === 'where') { if (main) set({}); } else if (m.t === 'end') onEnd(); };
  const live = (l: LiveState) => set({ slide: l.slide, step: l.step, mask: l.mask }, false); steered.add(live); if (!main) mine.postMessage({ t: 'where' } satisfies Msg);
  return () => { steered.delete(live); if (main) mine.postMessage({ t: 'end' } satisfies Msg); mine.close(); if (ch === mine) ch = null; };
}
export const run = {
  start: (slide?: string) => { const l = slides(), at = l.find((s) => s.id === slide) ?? l[0] ?? useDeck.getState().deck!.slides[0]; set({ slide: at.id, step: 0, mask: '' }); },
  to: (slide: string, step = 0) => set({ slide, step, mask: '' }),
  next: () => { const s = useRun.getState(), l = slides(), i = l.findIndex((x) => x.id === s.slide); if (s.mask) return set({ mask: '' }); if (i < 0) { if (l[0]) set({ slide: l[0].id, step: 0 }); return; } if (s.step < groups(l[i]).length - 1) set({ step: s.step + 1 }); else if (l[i + 1]) set({ slide: l[i + 1].id, step: 0 }); else useRun.setState({ ended: true }); },
  prev: () => { const s = useRun.getState(), l = slides(), i = l.findIndex((x) => x.id === s.slide); if (s.ended) return useRun.setState({ ended: false }); if (s.mask) return set({ mask: '' }); if (s.step > 0) set({ step: s.step - 1 }); else if (i > 0) set({ slide: l[i - 1].id, step: groups(l[i - 1]).length - 1 }); },
  mask: (m: Mask) => set({ mask: useRun.getState().mask === m ? '' : m }),
  jump: (w: string) => { const l = slides(), i = l.findIndex((x) => x.id === useRun.getState().slide); if (w === 'next') run.next(); else if (w === 'prev') run.prev(); else { const t = w === 'first' ? l[0] : w === 'last' ? l[l.length - 1] : (l.find((x) => x.id === w) ?? l[Number(w) - 1]); if (t && t !== l[i]) set({ slide: t.id, step: 0, mask: '' }); } },
  slides,
};
/** Keys that work on the big screen and in the presenter window. */
export function runKey(e: KeyboardEvent): boolean {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.ctrlKey || e.metaKey || e.altKey) return false; const k = e.key;
  if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter', 'n'].includes(k)) { if ((k === ' ' || k === 'Enter') && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) return false; run.next(); } else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p'].includes(k)) run.prev(); else if (k === 'b' || k === '.') run.mask('black'); else if (k === 'w' || k === ',') run.mask('white'); else if (k === 'Home') run.jump('first'); else if (k === 'End') run.jump('last'); else return false;
  e.preventDefault(); return true;
}
