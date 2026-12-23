import { Editor, Extension, InputRule, Mark, Node } from '@tiptap/core';
import Bold from '@tiptap/extension-bold';
import Document from '@tiptap/extension-document';
import Italic from '@tiptap/extension-italic';
import Link from '@tiptap/extension-link';
import Paragraph from '@tiptap/extension-paragraph';
import Strike from '@tiptap/extension-strike';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import Text from '@tiptap/extension-text';
import Underline from '@tiptap/extension-underline';
import { UndoRedo } from '@tiptap/extensions';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { useLayoutEffect, useRef } from 'react';
import { create } from 'zustand';
import { linkUrl } from '../../shared/clean';
import { fontName, onColor, paint } from '../../shared/themes';
import type { Item, Para, Run, TextBox, Theme } from '../../shared/types';
import { change, edit, patchItems, selected, useDeck } from '../lib/store';
import { boxStyle, fontStack, INDENT, marks } from '../render/Text';

/** The text box that is being written in right now, so the panel on the right can format the selected words. */
export const useWriting = create<{ ed: Editor | null; tick: number }>(() => ({ ed: null, tick: 0 }));

const Look = Mark.create<{ th: Theme }>({
  name: 'look', addOptions: () => ({ th: null as unknown as Theme }), addAttributes: () => ({ c: { default: null }, z: { default: null }, f: { default: null } }), parseHTML: () => [],
  renderHTML({ mark }) { const { c, z, f } = mark.attrs, th = this.options.th; return ['span', { style: [c && `color:${paint(c, th)}`, z && `font-size:${z}px`, f && `font-family:${fontStack(fontName(f, th)).replace(/"/g, "'")}`].filter(Boolean).join(';') }, 0]; },
});
const Break = Node.create({ name: 'hardBreak', inline: true, group: 'inline', selectable: false, linebreakReplacement: true, parseHTML: () => [{ tag: 'br' }], renderHTML: () => ['br'], renderText: () => '\n', addKeyboardShortcuts() { return { 'Shift-Enter': () => this.editor.commands.insertContent({ type: 'hardBreak' }) }; } });
const P = Paragraph.extend({
  addAttributes: () => ({ l: { default: null, parseHTML: (e) => (e.closest('ol') ? 'n' : e.closest('ul') ? 'b' : null), renderHTML: () => ({}) }, d: { default: 0, renderHTML: () => ({}) }, al: { default: null, renderHTML: (a) => (a.al ? { style: `text-align:${a.al}` } : {}) } }),
  parseHTML: () => [{ tag: 'p' }, { tag: 'li' }, { tag: 'h1' }, { tag: 'h2' }, { tag: 'h3' }, { tag: 'h4' }],
});
export type Attrs = { l?: 'b' | 'n' | null; d?: number; al?: string | null };
/** Change every paragraph the selection touches. */
export function setParas(ed: Editor, f: (a: Required<Attrs>) => Attrs) {
  const { state } = ed, tr = state.tr; state.doc.nodesBetween(state.selection.from, state.selection.to, (n, pos) => { if (n.type.name === 'paragraph') tr.setNodeMarkup(pos, undefined, { ...n.attrs, ...f(n.attrs as Required<Attrs>) }); }); ed.view.dispatch(tr);
}
/** A box that is bold stays bold when it is empty and you start to write. */
const Keep = Extension.create<{ on: string[] }>({
  name: 'keep', addOptions: () => ({ on: [] }),
  addProseMirrorPlugins() { const on = this.options.on; return [new Plugin({ appendTransaction: (trs, _old, s) => (on.length && !s.doc.textContent && !s.storedMarks && !trs.some((t) => t.storedMarksSet) ? s.tr.setStoredMarks(on.map((m) => s.schema.marks[m].create())) : null) })]; },
});
const Lists = Extension.create({
  name: 'lists',
  addInputRules() { const rule = (find: RegExp, l: 'b' | 'n') => new InputRule({ find, handler: ({ range, chain, state }) => { if (state.selection.$from.parent.attrs.l) return null; chain().deleteRange(range).updateAttributes('paragraph', { l }).run(); } }); return [rule(/^\s*[-*•]\s$/, 'b'), rule(/^\s*1[.)]\s$/, 'n')]; },
  addKeyboardShortcuts() {
    const at = () => this.editor.state.selection.$from, level = (n: number) => () => { if (!at().parent.attrs.l) return false; setParas(this.editor, (a) => ({ d: Math.max(0, Math.min(5, a.d + n)) })); return true; };
    const out = () => { const p = at().parent; if (!p.attrs.l) return false; if (p.attrs.d) return level(-1)(); return this.editor.commands.updateAttributes('paragraph', { l: null }); };
    return { Tab: () => { level(1)(); return true; }, 'Shift-Tab': () => { level(-1)(); return true; }, Enter: () => (at().parent.attrs.l && !at().parent.content.size ? out() : false), Backspace: () => (this.editor.state.selection.empty && at().parentOffset === 0 ? out() : false), Escape: () => { edit(null); return true; } };
  },
  addProseMirrorPlugins() {
    return [new Plugin({ props: { decorations(state) { const list: { l?: 'b' | 'n'; d?: number }[] = [], pos: [number, number][] = []; state.doc.forEach((n, o) => { list.push({ l: n.attrs.l ?? undefined, d: n.attrs.d }); pos.push([o, o + n.nodeSize]); }); const m = marks(list); return DecorationSet.create(state.doc, pos.flatMap(([a, b], i) => (m[i] || list[i].d ? [Decoration.node(a, b, { ...(m[i] ? { 'data-m': m[i] } : {}), style: `padding-inline-start:${INDENT * ((list[i].d ?? 0) + (m[i] ? 1 : 0))}em` })] : []))); } } })];
  },
});

export function toDoc(t: TextBox) {
  return { type: 'doc', content: t.ps.map((p) => ({ type: 'paragraph', attrs: { l: p.l ?? null, d: p.d ?? 0, al: p.al ?? null }, content: p.r.flatMap((r) => {
    const m = [...(r.b || t.b ? [{ type: 'bold' }] : []), ...(r.i || t.i ? [{ type: 'italic' }] : []), ...(r.u || t.u ? [{ type: 'underline' }] : []), ...(r.s || t.s ? [{ type: 'strike' }] : []), ...(r.v ? [{ type: r.v === 'sub' ? 'subscript' : 'superscript' }] : []), ...(r.a ? [{ type: 'link', attrs: { href: r.a } }] : []), ...(r.c || r.z || r.f ? [{ type: 'look', attrs: { c: r.c ?? null, z: r.z ?? null, f: r.f ?? null } }] : [])];
    return r.t.split('\n').flatMap((x, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...(x ? [{ type: 'text', text: x, marks: m }] : [])]);
  }) })) };
}
export function fromDoc(ed: Editor, t: TextBox): TextBox {
  const ps: Para[] = []; ed.state.doc.forEach((n) => { const r: Run[] = []; n.forEach((c) => { const q: Run = { t: c.type.name === 'hardBreak' ? '\n' : (c.text ?? '') }; for (const m of c.marks) { const k = ({ bold: 'b', italic: 'i', underline: 'u', strike: 's' } as const)[m.type.name as 'bold']; if (k) q[k] = true; else if (m.type.name === 'subscript') q.v = 'sub'; else if (m.type.name === 'superscript') q.v = 'sup'; else if (m.type.name === 'link') q.a = m.attrs.href; else if (m.type.name === 'look') { if (m.attrs.c) q.c = m.attrs.c; if (m.attrs.z) q.z = m.attrs.z; if (m.attrs.f) q.f = m.attrs.f; } } r.push(q); }); ps.push({ r, ...(n.attrs.l ? { l: n.attrs.l } : {}), ...(n.attrs.d ? { d: n.attrs.d } : {}), ...(n.attrs.al ? { al: n.attrs.al } : {}) }); });
  return lift({ ...t, ps });
}
/** Bold on every word belongs to the box, not to each word. */
export function lift(t: TextBox): TextBox {
  const all = t.ps.flatMap((p) => p.r).filter((r) => r.t.trim()), out = { ...t }; if (!all.length) return t;
  for (const k of ['b', 'i', 'u', 's'] as const) { delete out[k]; if (all.every((r) => r[k])) out[k] = true; }
  return { ...out, ps: t.ps.map((p) => ({ ...p, r: p.r.map((r) => { const q = { ...r }; for (const k of ['b', 'i', 'u', 's'] as const) if (out[k]) delete q[k]; return q; }) })) };
}
export const emptyText = (it: Item): TextBox => ({ ps: [{ r: [] }], font: '@body', size: 24, color: it.shape && it.shape.fill !== 'none' ? onColor(paint(it.shape.fill, useDeck.getState().deck!.theme).slice(0, 7)) : '@text', al: 'center', va: 'middle', lh: 1.25, pad: 0 });

export function TextEdit({ it, th }: { it: Item; th: Theme }) {
  const host = useRef<HTMLDivElement>(null), start = useRef(it), t0 = it.text ?? emptyText(it);
  useLayoutEffect(() => {
    const first = start.current, had = first.text ?? emptyText(first); const src = first.hint ? { ...had, ps: [{ r: [] }] } : had; let latest = first; const slide = useDeck.getState().slideId;
    const ed = new Editor({
      element: host.current!, content: toDoc(src), autofocus: false, editorProps: { attributes: { class: 'tejas-write', spellcheck: 'true', 'aria-label': 'Text' } }, enableInputRules: true,
      extensions: [Document, P, Text, Break, Bold, Italic, Underline, Strike, Subscript, Superscript, Link.configure({ openOnClick: false, autolink: true, defaultProtocol: 'https', isAllowedUri: (u) => !!linkUrl(u) || !/:/.test(u) }), Look.configure({ th }), Lists, UndoRedo, Keep.configure({ on: (['b', 'i', 'u', 's'] as const).filter((k) => had[k]).map((k) => MARK[k]) })],
      onUpdate({ editor }) {
        const now = useDeck.getState().deck?.slides.find((s) => s.id === slide)?.items.find((x) => x.id === first.id); if (!now) return; latest = now;
        const text = fromDoc(editor as Editor, now.text ?? had), need = Math.ceil((editor.view.dom as HTMLElement).offsetHeight + (text.pad ?? 0) * 2), empty = !editor.getText().trim();
        change([{ o: 'i', s: slide, id: first.id, p: { ...(first.hint && empty ? { text: had, hint: true } : { text, ...(now.hint ? { hint: null } : {}) }), ...(now.type === 'text' && need > now.h ? { h: need, ...(text.va === 'bottom' ? { y: now.y - (need - now.h) } : text.va === 'middle' ? { y: now.y - (need - now.h) / 2 } : {}) } : {}) } }], `write:${first.id}`);
      },
      onTransaction: () => useWriting.setState((s) => ({ tick: s.tick + 1 })),
    });
    if (!first.hint && plainLen(had)) ed.commands.selectAll();
    // right away, so that not even the first fast key is lost
    ed.view.focus(); if (!ed.state.doc.textContent) ed.view.dispatch(ed.state.tr.setStoredMarks((['b', 'i', 'u', 's'] as const).filter((k) => had[k]).map((k) => ed.schema.marks[MARK[k]].create()))); useWriting.setState({ ed });
    return () => {
      const empty = !ed.getText().trim(), first1 = ed.getText().split('\n')[0].trim().slice(0, 120), dk = useDeck.getState().deck;
      // a deck without a name takes the title of its first slide
      if (first.role === 'title' && !empty && dk?.title === 'Untitled deck' && dk.slides[0].id === slide) change([{ o: 'deck', p: { title: first1 } }], `write:${first.id}`);
      useWriting.setState({ ed: null }); ed.destroy(); void latest;
      const now = useDeck.getState().deck?.slides.find((s) => s.id === slide)?.items.find((x) => x.id === first.id);
      if (empty && now) { if (now.type === 'text' && !now.role && !now.hint) change([{ o: 'i-', s: slide, id: now.id }], `write:${first.id}`); else if (now.type === 'shape' && now.text && !first.text) change([{ o: 'i', s: slide, id: now.id, p: { text: null } }], `write:${first.id}`); }
    };
  }, []);
  return <div ref={host} data-write onPointerDown={(e) => e.stopPropagation()} style={{ ...boxStyle(t0, th), fontWeight: 400, fontStyle: 'normal', cursor: 'text', userSelect: 'text' }} />;
}
const plainLen = (t: TextBox) => t.ps.some((p) => p.r.some((r) => r.t));

/* ---- formatting, for the selected words or for whole boxes ---- */
export interface Fmt { font: string; size: number; color: string; b: boolean; i: boolean; u: boolean; s: boolean; v?: 'sub' | 'sup'; al: string; l?: 'b' | 'n' | null; va: string; lh: number; ls: number; pad: number; link?: string }
export function readFmt(items: Item[], ed: Editor | null): Fmt | null {
  const it = items.find((x) => x.text) ?? items.find((x) => x.type === 'shape' && !/line|elbow/.test(x.shape!.kind)); if (!it) return null; const t = it.text ?? emptyText(it), r = t.ps[0]?.r[0];
  const box: Fmt = { font: r?.f ?? t.font, size: r?.z ?? t.size, color: r?.c ?? t.color, b: !!(t.b || r?.b), i: !!(t.i || r?.i), u: !!(t.u || r?.u), s: !!(t.s || r?.s), v: r?.v, al: t.ps[0]?.al ?? t.al ?? 'left', l: t.ps[0]?.l, va: t.va ?? 'top', lh: t.lh ?? 1.35, ls: t.ls ?? 0, pad: t.pad ?? 0, link: r?.a };
  if (!ed || ed.isDestroyed) return box; const k = ed.getAttributes('look'), p = ed.state.selection.$from.parent.attrs;
  return { ...box, font: k.f ?? t.font, size: k.z ?? t.size, color: k.c ?? t.color, b: ed.isActive('bold'), i: ed.isActive('italic'), u: ed.isActive('underline'), s: ed.isActive('strike'), v: ed.isActive('subscript') ? 'sub' : ed.isActive('superscript') ? 'sup' : undefined, al: p.al ?? t.al ?? 'left', l: p.l, link: ed.getAttributes('link').href };
}
const RUN = { font: 'f', size: 'z', color: 'c' } as const, MARK = { b: 'bold', i: 'italic', u: 'underline', s: 'strike' } as const;
export function setFmt<K extends keyof Fmt>(k: K, v: Fmt[K], key = `fmt-${k}`) {
  const ed = useWriting.getState().ed; const editing = useDeck.getState().editing;
  if (ed && editing) {
    const c = ed.chain(); if (k !== 'size' && k !== 'font') c.focus();
    if (k in MARK) return void (v ? c.setMark(MARK[k as 'b']) : c.unsetMark(MARK[k as 'b'])).run();
    if (k in RUN) { const { selection } = ed.state; if (selection.empty) { /* nothing marked: the whole box */ } else return void c.setMark('look', { ...ed.getAttributes('look'), [RUN[k as 'font']]: v }).run(); }
    if (k === 'v') { c.unsetMark('subscript').unsetMark('superscript'); if (v) c.setMark(v === 'sub' ? 'subscript' : 'superscript'); return void c.run(); }
    if (k === 'l') return setParas(ed, () => ({ l: v as 'b' | 'n' | null })); if (k === 'al') return setParas(ed, () => ({ al: v as string }));
    if (k === 'link') { const u = v ? linkUrl(v as string) || linkUrl(`https://${v}`) : ''; return void (u ? c.extendMarkRange('link').setLink({ href: u }) : c.extendMarkRange('link').unsetLink()).run(); }
  }
  patchItems((it) => {
    if (!it.text && it.type !== 'shape') return null; const t = it.text ?? emptyText(it), each = (f: (r: Run) => Run) => t.ps.map((p) => ({ ...p, r: p.r.map(f) })); const wipe = (q: keyof Run) => each((r) => { const n = { ...r }; delete n[q]; return n; });
    if (k in RUN) return { text: { ...t, [k]: v, ps: wipe(RUN[k as 'font']) } }; if (k in MARK) return { text: { ...t, [k]: v || undefined, ps: wipe(k as 'b') } };
    if (k === 'v') return { text: { ...t, ps: each((r) => ({ ...r, v: v as Run['v'] })) } }; if (k === 'l') return { text: { ...t, ps: t.ps.map((p) => ({ ...p, l: (v as Para['l']) || undefined, ...(v ? {} : { d: undefined }) })) } };
    if (k === 'al') return { text: { ...t, al: v as TextBox['al'], ps: t.ps.map((p) => ({ ...p, al: undefined })) } }; if (k === 'link') { const u = v ? linkUrl(v as string) || linkUrl(`https://${v}`) : ''; return { text: { ...t, ps: each((r) => ({ ...r, a: u || undefined })) } }; }
    return { text: { ...t, [k]: v } };
  }, key, selected());
  // the open text box draws itself from the saved box, except for its own words
  if (ed && editing && k in RUN) { const m = ed.schema.marks.look; const tr = ed.state.tr; ed.state.doc.descendants((n, pos) => { const l = n.marks.find((x) => x.type === m); if (l) { tr.removeMark(pos, pos + n.nodeSize, m); const a: Record<string, unknown> = { ...l.attrs, [RUN[k as 'font']]: null }; if (a.c || a.z || a.f) tr.addMark(pos, pos + n.nodeSize, m.create(a)); } }); if (tr.docChanged) ed.view.dispatch(tr); }
}
