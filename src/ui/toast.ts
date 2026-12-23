import { create } from 'zustand';
interface T { id: number; text: string; kind: 'ok' | 'bad'; act?: { label: string; run: () => void } }
export const useToasts = create<{ list: T[] }>(() => ({ list: [] }));
let n = 0;
export function toast(text: string, kind: T['kind'] = 'ok', act?: T['act']) {
  const id = ++n; useToasts.setState((s) => ({ list: [...s.list.filter((x) => x.text !== text), { id, text, kind, act }].slice(-3) }));
  setTimeout(() => dismiss(id), act ? 8000 : kind === 'bad' ? 6000 : 3000);
}
export const dismiss = (id: number) => useToasts.setState((s) => ({ list: s.list.filter((x) => x.id !== id) }));

export const ago = (t: number) => { const s = (Date.now() - t) / 1000; return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : new Date(t).toLocaleDateString(); };
export const copyText = async (t: string, say = 'Copied.') => { try { await navigator.clipboard.writeText(t); toast(say); } catch { toast('The browser did not allow copying. Select the text and copy it yourself.', 'bad'); } };
