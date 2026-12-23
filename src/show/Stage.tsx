import { useLayoutEffect, useRef, useState } from 'react';
import type { Anim, Deck, Item, Slide, Votes } from '../../shared/types';
import { SlideView } from '../render/SlideView';
import { groups, hiddenAt, times } from './steps';

const EASE = 'cubic-bezier(.22,.8,.3,1)';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function play(el: HTMLElement, a: Anim, at: number, W: number, H: number) {
  const base = el.style.transform || '', o = el.style.opacity || '1', t = (x: string) => `${x} ${base}`.trim(); const d = a.dir ?? (a.fx === 'rise' ? 'up' : 'left');
  const far = { left: `translateX(-${W}px)`, right: `translateX(${W}px)`, up: `translateY(-${H}px)`, down: `translateY(${H}px)` }[d];
  const opt: KeyframeAnimationOptions = { duration: calm() ? 1 : a.ms, delay: calm() ? 0 : at, easing: EASE, fill: 'both' };
  let k: Keyframe[];
  if (a.kind === 'in') { el.style.visibility = 'visible'; k = a.fx === 'rise' ? [{ opacity: 0, transform: t('translateY(48px)') }, { opacity: o, transform: base || 'none' }] : a.fx === 'fly' ? [{ transform: t(far) }, { transform: base || 'none' }] : a.fx === 'zoom' ? [{ opacity: 0, transform: `${base} scale(.4)` }, { opacity: o, transform: `${base} scale(1)` }] : a.fx === 'wipe' ? [{ clipPath: { left: 'inset(-5% 100% -5% -5%)', right: 'inset(-5% -5% -5% 100%)', up: 'inset(-5% -5% 100% -5%)', down: 'inset(100% -5% -5% -5%)' }[d] }, { clipPath: 'inset(-5%)' }] : [{ opacity: 0 }, { opacity: o }]; }
  else if (a.kind === 'out') { k = a.fx === 'fly' ? [{ transform: base || 'none' }, { transform: t(far) }] : a.fx === 'zoom' ? [{ opacity: o, transform: `${base} scale(1)` }, { opacity: 0, transform: `${base} scale(.4)` }] : [{ opacity: o }, { opacity: 0 }]; }
  else { opt.fill = 'none'; opt.easing = 'ease-in-out'; k = a.fx === 'spin' ? [{ transform: `${base} rotate(0deg)` }, { transform: `${base} rotate(360deg)` }] : a.fx === 'grow' ? [{ transform: `${base} scale(1)` }, { transform: `${base} scale(1.25)` }, { transform: `${base} scale(1)` }] : a.fx === 'shake' ? [0, -14, 12, -8, 6, 0].map((x) => ({ transform: t(`translateX(${x}px)`) })) : [1, 1.08, 1, 1.08, 1].map((x) => ({ transform: `${base} scale(${x})` })); }
  return el.animate(k, opt);
}
/** Things with the same `mid` move, turn and resize from their old place to the new one. */
function morph(from: Slide, to: Slide, root: HTMLElement, ms: number) {
  const old = new Map(from.items.filter((x) => !x.hide && !x.hint).map((x) => [x.mid ?? x.id, x]));
  for (const it of to.items) {
    const el = root.querySelector<HTMLElement>(`[data-id="${it.id}"]`); if (!el) continue; const a = old.get(it.mid ?? it.id); const o: KeyframeAnimationOptions = { duration: ms, easing: 'cubic-bezier(.5,0,.15,1)', fill: 'backwards' };
    if (!a || a.type !== it.type) { el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: it.op ?? 1 }], o); continue; }
    const flip = `${it.flipX ? ' scaleX(-1)' : ''}${it.flipY ? ' scaleY(-1)' : ''}`, k = it.type === 'text' ? (a.text!.size / it.text!.size) : 0, c = (x: Item) => [x.x + x.w / 2, x.y + x.h / 2];
    // text grows from the corner it is written from, so lines stay together
    if (k) { const dx = a.x - it.x, dy = a.text!.va === 'bottom' ? a.y + a.h - it.y - it.h : a.y - it.y; el.style.transformOrigin = `0 ${it.text!.va === 'bottom' ? '100%' : '0'}`; el.animate([{ transform: `translate(${dx}px,${dy}px) rotate(${a.rot ?? 0}deg) scale(${k})${flip}`, opacity: a.op ?? 1 }, { transform: `rotate(${it.rot ?? 0}deg) scale(1)${flip}`, opacity: it.op ?? 1 }], o).onfinish = () => { el.style.transformOrigin = ''; }; continue; }
    const [ax, ay] = c(a), [bx, by] = c(it); el.animate([{ transform: `translate(${ax - bx}px,${ay - by}px) rotate(${a.rot ?? 0}deg) scale(${a.w / it.w},${a.h / it.h})${flip}`, opacity: a.op ?? 1 }, { transform: `translate(0,0) rotate(${it.rot ?? 0}deg) scale(1,1)${flip}`, opacity: it.op ?? 1 }], o);
  }
}

export function Stage({ deck, slide, step, votes, still }: { deck: Deck; slide: Slide; step: number; votes?: Votes; still?: boolean }) {
  const now = useRef<HTMLDivElement>(null), old = useRef<HTMLDivElement>(null), last = useRef<{ slide: Slide; step: number } | null>(null), running = useRef<Animation[]>([]), [leaving, setLeaving] = useState<{ slide: Slide; step: number } | null>(null);
  const index = Math.max(0, deck.slides.findIndex((s) => s.id === slide.id));
  const changed = last.current && last.current.slide.id !== slide.id;
  // remember the slide we come from while the new one is drawn for the first time
  const prev = changed ? last.current : leaving;
  useLayoutEffect(() => {
    const was = last.current, root = now.current!; last.current = { slide, step }; const back = was && deck.slides.findIndex((s) => s.id === was.slide.id) > index;
    if (was && was.slide.id === slide.id && was.step === step) return;
    running.current.forEach((a) => a.cancel()); running.current = []; const hid = hiddenAt(slide, step);
    root.querySelectorAll<HTMLElement>('[data-slide] > [data-id]').forEach((el) => { el.style.visibility = hid.has(el.dataset.id!) ? 'hidden' : ''; });
    let wait = 0;
    if (was && was.slide.id !== slide.id) {
      const tr = slide.tr, fx = tr?.fx ?? 'none', ms = calm() && fx !== 'none' ? 150 : (tr?.ms ?? 0), o = old.current;
      if (fx !== 'none' && ms && !still) {
        wait = ms; setLeaving(was); const opt: KeyframeAnimationOptions = { duration: ms, easing: EASE, fill: 'both' }, sgn = back ? -1 : 1, A = (el: HTMLElement | null, k: Keyframe[], e = opt) => { if (el) running.current.push(el.animate(k, e)); }; root.style.zIndex = '2'; if (o) o.style.zIndex = '1';
        if (calm()) A(root, [{ opacity: 0 }, { opacity: 1 }]);
        else switch (fx) {
          case 'fade': A(root, [{ opacity: 0 }, { opacity: 1 }]); break;
          case 'dissolve': A(root, [{ opacity: 0, filter: 'blur(14px)' }, { opacity: 1, filter: 'blur(0)' }]); A(o, [{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(14px)' }]); break;
          case 'push': A(root, [{ transform: `translateX(${sgn * 100}%)` }, { transform: 'none' }]); A(o, [{ transform: 'none' }, { transform: `translateX(${sgn * -100}%)` }]); break;
          case 'cover': A(root, [{ transform: `translateX(${sgn * 100}%)` }, { transform: 'none' }]); break;
          case 'uncover': root.style.zIndex = '1'; if (o) o.style.zIndex = '2'; A(o, [{ transform: 'none' }, { transform: `translateX(${sgn * -100}%)` }]); break;
          case 'wipe': A(root, [{ clipPath: sgn > 0 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)' }, { clipPath: 'inset(0)' }]); break;
          case 'zoom': A(root, [{ opacity: 0, transform: 'scale(.82)' }, { opacity: 1, transform: 'none' }]); A(o, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.18)' }]); break;
          case 'flip': A(o, [{ transform: 'perspective(2400px) rotateY(0)' }, { transform: `perspective(2400px) rotateY(${sgn * -90}deg)` }], { ...opt, duration: ms / 2, easing: 'ease-in' }); A(root, [{ transform: `perspective(2400px) rotateY(${sgn * 90}deg)`, visibility: 'visible' }, { transform: 'perspective(2400px) rotateY(0)', visibility: 'visible' }], { ...opt, delay: ms / 2, duration: ms / 2, easing: 'ease-out' }); break;
          case 'morph': if (o) o.style.visibility = 'hidden'; morph(was.slide, slide, root, ms); break;
        }
        const t = setTimeout(() => { setLeaving(null); running.current.forEach((a) => a.cancel()); running.current = []; auto(0); }, ms); return () => clearTimeout(t);
      }
    }
    // run what belongs to this step; going back simply shows the result
    const forward = !was || was.slide.id !== slide.id || was.step < step;
    if (forward && !still) auto(wait);
    function auto(extra: number) { if (back) return; for (const { a, at } of times(groups(slide)[step] ?? [])) { const el = root.querySelector<HTMLElement>(`[data-slide] > [data-id="${a.item}"]`); if (el) running.current.push(play(el, a, at + extra, deck.w, deck.h)); } }
  }, [slide.id, step]);
  return <div style={{ position: 'relative', width: deck.w, height: deck.h, overflow: 'hidden', background: deck.theme.bg }}>
    {prev && prev.slide.id !== slide.id && <div ref={old} key={`old-${prev.slide.id}`} style={{ position: 'absolute', inset: 0 }}><SlideView slide={prev.slide} deck={deck} index={Math.max(0, deck.slides.findIndex((s) => s.id === prev.slide.id))} mode="export" hidden={hiddenAt(prev.slide, prev.step)} votes={votes} /></div>}
    <div ref={now} key={slide.id} style={{ position: 'absolute', inset: 0, zIndex: 2 }}><SlideView slide={slide} deck={deck} index={index} mode="show" votes={votes} hidden={still ? hiddenAt(slide, step) : undefined} /></div>
  </div>;
}
