import { useSyncExternalStore } from 'react';
const subs = new Set<() => void>(); const tell = () => subs.forEach((f) => f()); addEventListener('popstate', tell);
export const nav = (to: string, replace = false) => { history[replace ? 'replaceState' : 'pushState'](null, '', to); tell(); scrollTo(0, 0); };
export const usePath = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => location.pathname + location.search);
/** For links: normal clicks stay in the app, ctrl-click still opens a new tab. */
export const link = (to: string) => ({ href: to, onClick: (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); nav(to); } });
