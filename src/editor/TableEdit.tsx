import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import type { Item, Theme } from '../../shared/types';
import { change, edit, useDeck } from '../lib/store';
import { Table } from '../render/SlideView';

export const cellAt = { r: 0, c: 0 };
export function TableEdit({ it, th }: { it: Item; th: Theme }) {
  const box = useRef<HTMLDivElement>(null), t = it.table!;
  useEffect(() => { focus(Math.min(cellAt.r, t.rows.length - 1), Math.min(cellAt.c, t.rows[0].length - 1)); }, []);
  const focus = (r: number, c: number) => { const e = box.current?.querySelector<HTMLTextAreaElement>(`[data-cell="${r}-${c}"]`); e?.focus(); e?.select(); };
  const put = (r: number, c: number, v: string) => change([{ o: 'i', s: useDeck.getState().slideId, id: it.id, p: { table: { ...t, rows: t.rows.map((x, i) => (i === r ? x.map((y, k) => (k === c ? { ...y, t: v } : y)) : x)) } } }], `cell:${it.id}-${r}-${c}`);
  const key = (e: React.KeyboardEvent, r: number, c: number) => {
    const R = t.rows.length, C = t.rows[0].length; e.stopPropagation(); if (e.key === 'Escape') return edit(null);
    if (e.key === 'Tab') { e.preventDefault(); let i = r * C + c + (e.shiftKey ? -1 : 1); if (i >= R * C) { flushSync(() => change([{ o: 'i', s: useDeck.getState().slideId, id: it.id, p: { table: { ...t, rows: [...t.rows, t.rows[0].map(() => ({ t: '' }))] }, h: it.h + it.h / R } }])); focus(R, 0); return; } i = Math.max(0, i); focus(Math.floor(i / C), i % C); }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (r + 1 < R) focus(r + 1, c); }
  };
  /** Cells copied from Excel or Sheets fill the table. */
  const paste = (e: React.ClipboardEvent, r: number, c: number) => { const p = e.clipboardData.getData('text/plain'); if (!/\t|\n/.test(p.trimEnd())) return; e.preventDefault(); e.stopPropagation(); const g = p.trimEnd().replace(/\r/g, '').split('\n').slice(0, 60).map((l) => l.split('\t').slice(0, 20)), C = Math.min(20, Math.max(t.rows[0].length, c + Math.max(...g.map((x) => x.length)))), R = Math.min(60, Math.max(t.rows.length, r + g.length)); change([{ o: 'i', s: useDeck.getState().slideId, id: it.id, p: { table: { ...t, cols: C === t.rows[0].length ? t.cols : undefined, rows: Array.from({ length: R }, (_, i) => Array.from({ length: C }, (_x, k) => { const q = t.rows[i]?.[k] ?? { t: '' }, v = g[i - r]?.[k - c]; return v === undefined ? q : { ...q, t: v }; })) } } }]); };
  return <div ref={box} data-write onPointerDown={(e) => e.stopPropagation()} style={{ width: '100%', height: '100%' }}><Table it={it} th={th} cell={(r, c) => { const q = t.rows[r][c]; return <span style={{ display: 'grid' }}><span aria-hidden style={{ gridArea: '1/1', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' }}>{`${q.t}\u200b`}</span><textarea data-cell={`${r}-${c}`} aria-label={`Row ${r + 1}, column ${c + 1}`} rows={1} value={q.t} onFocus={() => { cellAt.r = r; cellAt.c = c; }} onChange={(e) => put(r, c, e.target.value)} onKeyDown={(e) => key(e, r, c)} onPaste={(e) => paste(e, r, c)} style={{ gridArea: '1/1', width: '100%', minWidth: 0, resize: 'none', background: 'transparent', border: 0, outline: 'none', padding: 0, margin: 0, font: 'inherit', color: 'inherit', textAlign: 'inherit', overflow: 'hidden', whiteSpace: 'pre-wrap' }} /></span>; }} /></div>;
}
