import { memo, type CSSProperties } from 'react';
import { fontName, paint } from '../../shared/themes';
import type { Para, TextBox, Theme } from '../../shared/types';

export const fontStack = (f: string) => `"${f} Variable", "${f}", "Inter Variable", "Noto Sans Telugu Variable", "Noto Sans Devanagari Variable", system-ui, sans-serif`;
const BULLETS = ['•', '–', '▪', '•', '–', '▪'];
/** The mark in front of every paragraph: a bullet, or a number that counts on per level. */
export function marks(ps: Pick<Para, 'l' | 'd'>[]): string[] {
  const at: number[] = [];
  return ps.map((p) => { const d = p.d ?? 0; if (!p.l) { at.length = 0; return ''; } at.length = Math.min(at.length, d + 1); if (p.l === 'b') { at[d] = 0; return BULLETS[d]; } at[d] = (at[d] ?? 0) + 1; return d === 1 ? `${String.fromCharCode(96 + ((at[d] - 1) % 26) + 1)}.` : `${at[d]}.`; });
}
export const INDENT = 1.35; // em per level
export function boxStyle(t: TextBox, th: Theme): CSSProperties {
  return {
    width: '100%', height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: t.va === 'middle' ? 'center' : t.va === 'bottom' ? 'flex-end' : 'flex-start',
    padding: t.pad ?? 0, fontFamily: fontStack(fontName(t.font, th)), fontSize: t.size, color: paint(t.color, th), lineHeight: t.lh ?? 1.35, letterSpacing: t.ls ? `${t.ls}px` : undefined, textAlign: t.al ?? 'left', direction: t.rtl ? 'rtl' : undefined,
    fontWeight: t.b ? 700 : 400, fontStyle: t.i ? 'italic' : undefined, whiteSpace: 'pre-wrap', overflowWrap: 'break-word', wordBreak: 'break-word',
  };
}
const deco = (u?: boolean, s?: boolean) => [u && 'underline', s && 'line-through'].filter(Boolean).join(' ') || undefined;

export const TextView = memo(function TextView({ text: t, th, links }: { text: TextBox; th: Theme; links?: boolean }) {
  const m = marks(t.ps);
  return (
    <div style={boxStyle(t, th)}>
      {t.ps.map((p, i) => (
        <p key={i} style={{ margin: 0, position: 'relative', textAlign: p.al, flexShrink: 0, minHeight: `${t.lh ?? 1.35}em`, ...(p.l ? { [t.rtl ? 'paddingRight' : 'paddingLeft']: `${INDENT * ((p.d ?? 0) + 1)}em` } : p.d ? { paddingLeft: `${INDENT * p.d}em` } : {}) }}>
          {m[i] && <span aria-hidden style={{ display: 'inline-block', width: `${INDENT}em`, marginLeft: t.rtl ? 0 : `-${INDENT}em`, marginRight: t.rtl ? `-${INDENT}em` : 0, textAlign: 'left', textIndent: 0, opacity: 0.85 }}>{m[i]}</span>}
          {p.r.map((r, k) => {
            const u = deco(r.u || t.u, r.s || t.s);
            const st: CSSProperties = { fontWeight: r.b ? 700 : undefined, fontStyle: r.i ? 'italic' : undefined, textDecoration: u, color: r.c ? paint(r.c, th) : undefined, fontSize: r.v ? '0.65em' : r.z, fontFamily: r.f ? fontStack(fontName(r.f, th)) : undefined, verticalAlign: r.v === 'sub' ? 'sub' : r.v === 'sup' ? 'super' : undefined };
            return r.a && links ? <a key={k} href={r.a} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} style={{ ...st, color: st.color ?? 'inherit', textDecoration: 'underline' }}>{r.t}</a> : <span key={k} style={r.a ? { ...st, textDecoration: 'underline' } : st}>{r.t}</span>;
          })}
          {!p.r.some((r) => r.t) && '\u200b'}
        </p>
      ))}
    </div>
  );
});
