import type { CSSProperties, ReactNode } from 'react';
import { link, usePath } from '../lib/router';
import { useMe } from '../lib/session';
import { cx, Logo } from '../ui/ui';

/* The look of akashavyomlabs.vercel.app: navy on top, light below. Only the pages before the log-in are light, the editor stays dark. */
const NAVY = { '--color-night': '#050a18', '--color-night-800': '#0b1530', '--color-night-700': '#101d3d', '--color-line': '#1b2947', '--color-mist': '#a9b5c9' } as CSSProperties;
const LIGHT = { colorScheme: 'light', '--color-night': '#ffffff', '--color-night-800': '#ffffff', '--color-night-700': '#eef3fb', '--color-line': '#c6d2e4', '--color-ice': '#06122e', '--color-fog': '#2c3a52', '--color-mist': '#4a5a74', '--color-sky': '#1d56d8' } as CSSProperties;
/** For a piece of the editor shown inside a light page: it keeps its own dark colours. */
export const DARK = { colorScheme: 'dark', '--color-night': '#080b12', '--color-night-800': '#101621', '--color-line': '#243044', '--color-ice': '#f8fafc', '--color-fog': '#cbd5e1', '--color-mist': '#94a3b8', '--color-sky': '#38bdf8' } as CSSProperties;
const HERO = 'radial-gradient(ellipse 70% 90% at 15% 100%,#0a1f4d 0%,#050a18 70%)', COMPANY = 'https://akashavyomlabs.vercel.app';
export const wide = 'mx-auto w-full max-w-[1180px] px-4 sm:px-6';
const Out = ({ to, children }: { to: string; children: ReactNode }) => <a href={COMPANY + to} className="text-sky underline-offset-2 hover:underline">{children}</a>;

export function Site({ hero, children }: { hero?: ReactNode; children: ReactNode }) {
  const at = usePath(), signups = useMe((s) => s.signups), to = /[?&]to=[^&]+/.exec(at)?.[0].replace(/^&/, '?') ?? '', open = at.split('?')[0], spare = (p: string) => open === p && signups && 'max-sm:hidden';
  return <div className="flex min-h-dvh flex-col bg-[#f6f9fe]">
    <div className="text-fog" style={{ ...NAVY, background: hero ? HERO : '#050a18' }}><header className="border-b border-line"><div className={cx(wide, 'flex min-h-[68px] items-center justify-between gap-2')}>
      <a {...link('/')} className="flex items-center gap-2.5"><Logo size={32} /><span className="font-display text-xl font-semibold tracking-tight text-ice">Tejas</span></a>
      <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2"><a {...link('/live')} className="btn text-ice hover:bg-night-700 max-sm:hidden">Join live</a><a {...link(`/login${to}`)} className={cx('btn px-3! text-ice hover:bg-night-700 sm:px-4!', spare('/login'))}>Log in</a>{signups && <a {...link(`/register${to}`)} className={cx('btn btn-main px-3! sm:px-4!', spare('/register'))}>Create account</a>}</nav></div></header>{hero}</div>
    <main className="flex-1 text-fog" style={LIGHT}>{children}</main>
    <footer className="border-t border-[#dde5f0] text-sm text-mist" style={LIGHT}><div className={cx(wide, 'flex flex-wrap justify-between gap-x-6 gap-y-3 py-6')}><span>Tejas is made by <Out to="/">AkashaVyom Labs</Out></span><nav aria-label="Company" className="flex gap-5"><Out to="/privacy/">Privacy</Out><Out to="/terms/">Terms</Out><Out to="/contact/">Contact</Out></nav></div></footer></div>;
}
