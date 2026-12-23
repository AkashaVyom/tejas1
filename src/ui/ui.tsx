import { X } from 'lucide-react';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { dismiss, useToasts } from './toast';

export const Logo = ({ size = 32 }: { size?: number }) => <img src="/tejas.svg" alt="" width={size} height={size} draggable={false} className="shrink-0" />;
export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

type Kind = 'main' | 'line' | 'soft' | 'bad';
export function Button({ kind = 'line', className, busy, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: Kind; busy?: boolean }) {
  return <button type="button" {...p} disabled={p.disabled || busy} className={cx('btn', `btn-${kind}`, className)}>{busy && <span className="spin" aria-hidden />}{children}</button>;
}
/** A small square button with an icon. The label is read aloud and shown on hover. */
export function Tool({ label, on, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; on?: boolean }) {
  return <button type="button" title={label} aria-label={label} aria-pressed={on} {...p} className={cx('tool', className)}>{children}</button>;
}
export function Field({ label, hint, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId(); return <div className={className}><label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ice">{label}</label><input id={id} {...p} className="field" />{hint && <p className="mt-1.5 text-xs text-mist">{hint}</p>}</div>;
}
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null); useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  return createPortal(<dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onPointerDown={(e) => e.target === ref.current && onClose()} onKeyDown={(e) => e.stopPropagation()} className={cx('modal', wide ? 'max-w-3xl' : 'max-w-md')}>
    <div className="flex max-h-[inherit] flex-col"><header className="flex items-center justify-between gap-4 px-6 pt-5 pb-3"><h2 className="text-lg font-semibold text-ice">{title}</h2><Tool label="Close" onClick={onClose}><X size={18} /></Tool></header><div className="min-h-0 overflow-y-auto px-6 pb-6">{children}</div></div>
  </dialog>, document.body);
}
/* asking and confirming, without the grey boxes of the browser */
interface Ask { title: string; text?: string; label?: string; value?: string; ok: string; bad?: boolean; done: (v: string | null) => void }
const useAsk = create<{ a: Ask | null }>(() => ({ a: null }));
export const ask = (title: string, o: { label: string; value?: string; ok?: string; text?: string }) => new Promise<string | null>((done) => useAsk.setState({ a: { title, ok: 'Save', ...o, done } }));
export const sure = (title: string, o: { text?: string; ok: string; bad?: boolean }) => new Promise<boolean>((done) => useAsk.setState({ a: { title, ...o, done: (v) => done(v !== null) } }));
export function Asker() {
  const a = useAsk((s) => s.a), [v, setV] = useState(''); useEffect(() => setV(a?.value ?? ''), [a]); if (!a) return null; const end = (x: string | null) => { useAsk.setState({ a: null }); a.done(x); };
  return <Modal title={a.title} onClose={() => end(null)}><form onSubmit={(e) => { e.preventDefault(); end(v.trim()); }} className="space-y-5">{a.text && <p className="text-sm leading-relaxed text-mist">{a.text}</p>}{a.label && <Field label={a.label} value={v} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)} maxLength={2000} />}<div className="flex justify-end gap-2"><Button onClick={() => end(null)}>Cancel</Button><Button type="submit" kind={a.bad ? 'bad' : 'main'}>{a.ok}</Button></div></form></Modal>;
}
export function Toasts() { const list = useToasts((s) => s.list), box = useRef<HTMLDivElement>(null);
  // shown again each time, so that messages are also above an open window
  useEffect(() => { const b = box.current; if (!b?.showPopover) return; if (b.matches(':popover-open')) b.hidePopover(); if (list.length) b.showPopover(); }, [list]);
  return createPortal(<div ref={box} popover="manual" role="status" className="pointer-events-none fixed inset-x-0 top-auto bottom-6 z-[300] m-0 w-full flex-col items-center gap-2 border-0 bg-transparent px-4 text-fog open:flex">{list.map((t) => <div key={t.id} className={cx('pointer-events-auto flex max-w-lg items-center gap-3 rounded-xl border px-4 py-2.5 text-sm shadow-float', t.kind === 'bad' ? 'border-red-400/40 bg-[#2a1218] text-red-100' : 'border-line bg-night-700 text-ice')}>{t.text}{t.act && <button className="font-semibold text-sky" onClick={() => { t.act!.run(); dismiss(t.id); }}>{t.act.label}</button>}<button aria-label="Dismiss" className="text-mist hover:text-ice" onClick={() => dismiss(t.id)}><X size={15} /></button></div>)}</div>, document.body); }

/* ---- menus that open next to a button ---- */
const Close = createContext<() => void>(() => {});
export function Pop({ button, children, side = 'bottom', align = 'start', className }: { button: (p: { onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': true }) => ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'right' | 'left'; align?: 'start' | 'end' | 'center'; className?: string }) {
  const [open, setOpen] = useState(false), at = useRef<HTMLSpanElement>(null), box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open) return; const b = box.current!; const put = () => { const r = at.current!.firstElementChild!.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight, g = 8; let x = side === 'right' ? r.right + g : side === 'left' ? r.left - w - g : align === 'end' ? r.right - w : align === 'center' ? r.left + r.width / 2 - w / 2 : r.left, y = side === 'top' ? r.top - h - g : side === 'bottom' ? r.bottom + g : r.top; if (side === 'bottom' && y + h > innerHeight - g && r.top - h - g > 0) y = r.top - h - g; b.style.left = `${Math.max(g, Math.min(innerWidth - w - g, x))}px`; b.style.top = `${Math.max(g, Math.min(innerHeight - h - g, y))}px`; }; put(); const o = new ResizeObserver(put); o.observe(b);
    const away = (e: Event) => { const t = e.target as Element; if (!b.contains(t) && !at.current!.contains(t) && !t.closest?.('.modal')) setOpen(false); }; const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); (at.current?.firstElementChild as HTMLElement)?.focus(); } if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !(e.target instanceof HTMLInputElement)) { const all = [...b.querySelectorAll<HTMLElement>('button:not(:disabled)')], i = all.indexOf(document.activeElement as HTMLElement); e.preventDefault(); e.stopPropagation(); all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus(); } };
    addEventListener('pointerdown', away, true); addEventListener('keydown', key, true); addEventListener('resize', put); return () => { o.disconnect(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', key, true); removeEventListener('resize', put); };
  }, [open, side, align]);
  return <span ref={at} className="contents">{button({ onClick: () => setOpen((o) => !o), 'aria-expanded': open, 'aria-haspopup': true })}{open && createPortal(<div ref={box} className={cx('pop', className)} style={{ left: -9999, top: 0 }}><Close.Provider value={() => setOpen(false)}>{children}</Close.Provider></div>, at.current?.closest('dialog') ?? document.body)}</span>;
}
export function MenuItem({ children, onClick, bad, stay, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { bad?: boolean; stay?: boolean }) { const close = useContext(Close); return <button type="button" {...p} onClick={(e) => { if (!stay) close(); onClick?.(e); }} className={cx('pop-item', bad && 'text-red-300! hover:bg-red-500/15!', className)}>{children}</button>; }
export const useClose = () => useContext(Close);
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="flex flex-col items-center gap-2 px-6 py-14 text-center"><p className="font-display text-lg font-semibold text-ice">{title}</p><div className="max-w-sm text-sm leading-relaxed text-mist">{children}</div></div>;
/** Runs something that may fail: shows that it is busy and says what went wrong. */
export function useBusy(): [boolean, (f: () => Promise<unknown>) => Promise<void>, string, (s: string) => void] { const [b, setB] = useState(false), [err, setErr] = useState(''); return [b, async (f) => { if (b) return; setB(true); setErr(''); try { await f(); } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setB(false); } }, err, setErr]; }
