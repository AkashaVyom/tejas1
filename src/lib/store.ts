import { create } from 'zustand';
import { uid } from '../../shared/build';
import { apply, applyAll, invertAll, type Op } from '../../shared/ops';
import { canEdit, type Comment, type Deck, type Item, type LiveState, type Person, type Question, type Role, type Slide, type Votes } from '../../shared/types';
import { api, ApiError } from './api';
import { drafts, local, type LocalDeck } from './db';
import { toast } from '../ui/toast';

export type Status = 'loading' | 'saved' | 'saving' | 'offline' | 'gone';
interface State {
  id: string; deck: Deck | null; role: Role; status: Status; problem: string; cid: string;
  slideId: string; sel: string[]; editing: string | null;
  people: Person[]; comments: Comment[]; live: LiveState | null; votes: Votes; questions: Question[];
  canUndo: boolean; canRedo: boolean;
}
export const useDeck = create<State>(() => ({ id: '', deck: null, role: 'viewer', status: 'loading', problem: '', cid: '', slideId: '', sel: [], editing: null, people: [], comments: [], live: null, votes: {}, questions: [], canUndo: false, canRedo: false }));
const set = useDeck.setState, get = useDeck.getState;

/* What the server has confirmed, what is on its way, and what waits to be sent. The screen shows all three. */
let base: Deck | null = null, pending: { n: number; ops: Op[] }[] = [], outbox: Op[] = [], n = 0, cid = '', link = '';
let ws: WebSocket | null = null, tries = 0, owns = false, release: (() => void) | null = null, session = 0;
let sendTimer: ReturnType<typeof setTimeout> | undefined, retry: ReturnType<typeof setTimeout> | undefined, beat: ReturnType<typeof setInterval> | undefined, saveTimer: ReturnType<typeof setTimeout> | undefined;
let row: LocalDeck | null = null;
interface Step { ops: Op[]; slide: string; key?: string; at: number }
let undos: Step[] = [], redos: Step[] = [];
export const reactions = new Set<(e: string) => void>();
/** Somebody else, for example our own phone, moved the live presentation on. */
export const steered = new Set<(l: LiveState) => void>();

const view = () => { const d = pending.reduce((x, p) => applyAll(x, p.ops), base!); return applyAll(d, outbox); };
/** After others changed things, make sure we still point at something that exists. */
function show(deck: Deck, more: Partial<State> = {}) {
  const s = get(); let slideId = more.slideId ?? s.slideId; const cur = deck.slides.find((x) => x.id === slideId);
  if (!cur) { const was = s.deck?.slides.findIndex((x) => x.id === slideId) ?? 0; slideId = deck.slides[Math.min(Math.max(0, was), deck.slides.length - 1)].id; }
  const ids = new Set(deck.slides.find((x) => x.id === slideId)!.items.map((x) => x.id)); const sel = slideId === s.slideId ? s.sel.filter((x) => ids.has(x)) : (more.sel ?? []);
  set({ deck, slideId, sel: sel.length === s.sel.length && slideId === s.slideId ? s.sel : sel, editing: s.editing && ids.has(s.editing) ? s.editing : null, canUndo: undos.length > 0, canRedo: redos.length > 0, ...more, ...(more.slideId ? { slideId } : {}) });
}

/* ---- changing ---- */
/** Two changes to the same thing right after each other become one message. */
function queue(ops: Op[]) {
  for (const op of ops) { const l = outbox[outbox.length - 1]; if (op.o === 'i' && l?.o === 'i' && l.s === op.s && l.id === op.id) outbox[outbox.length - 1] = { ...l, p: { ...l.p, ...op.p } }; else if (op.o === 's' && l?.o === 's' && l.id === op.id) outbox[outbox.length - 1] = { ...l, p: { ...l.p, ...op.p } }; else if (op.o === 'deck' && l?.o === 'deck') outbox[outbox.length - 1] = { o: 'deck', p: { ...l.p, ...op.p } }; else outbox.push(op); }
  clearTimeout(sendTimer); sendTimer = setTimeout(flush, 220);
}
function perform(ops: Op[]) {
  const s = get(); const deck = applyAll(s.deck!, ops); if (deck === s.deck) return false;
  queue(ops); show(deck, { status: s.status === 'offline' ? 'offline' : 'saving' }); return true;
}
/** Change the deck. Changes with the same `key` within a second and a half are undone together (typing, colour picking). */
export function change(ops: Op[], key?: string) {
  const s = get(); if (!s.deck || !ops.length || !canEdit(s.role)) return;
  const back = invertAll(s.deck, ops), now = Date.now(), last = undos[undos.length - 1], slide = s.slideId;
  if (!perform(ops)) return;
  if (key && last?.key === key && now - last.at < 1500 && !redos.length) { last.ops = squash([...back, ...last.ops]); last.at = now; } else undos.push({ ops: back, slide, key, at: now });
  if (undos.length > 200) undos.shift(); redos = []; set({ canUndo: true, canRedo: false });
}
/** Later patches of one item win, so only the last value of each field is needed. */
function squash(ops: Op[]): Op[] { const out: Op[] = []; for (const op of ops) { const l = out[out.length - 1]; if (op.o === 'i' && l?.o === 'i' && l.id === op.id && l.s === op.s) out[out.length - 1] = { ...l, p: { ...l.p, ...op.p } }; else out.push(op); } return out; }
function step(from: Step[], to: Step[]) {
  const s = get(), st = from.pop(); if (!st || !s.deck) return; const back = invertAll(s.deck, st.ops); to.push({ ops: back, slide: s.slideId, at: 0 });
  // go to the slide where it happened, so the change can be seen
  const next = applyAll(s.deck, st.ops); const first = st.ops[0]; const target = first && 's' in first && typeof first.s === 'string' ? first.s : first?.o === 's+' ? first.s.id : first?.o === 's' || first?.o === 's>' ? first.id : st.slide;
  queue(st.ops); show(next, { status: s.status === 'offline' ? 'offline' : 'saving', editing: null, ...(next.slides.some((x) => x.id === target) ? { slideId: target, sel: s.sel } : {}) });
}
export const undo = () => step(undos, redos), redo = () => step(redos, undos);

/* ---- saving ---- */
function flush() {
  clearTimeout(sendTimer);
  if (row) { saveLocal(); return; }
  if (outbox.length) { pending.push({ n: ++n, ops: outbox }); outbox = []; keepDraft(); if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'ops', ...pending[pending.length - 1] })); }
}
async function saveLocal() {
  const d = get().deck; if (!row || !d) return; outbox = []; base = d; row = { ...row, deck: d, updated: Date.now() };
  try { await local.put(row); if (!outbox.length) set({ status: 'saved' }); } catch { toast('This browser has no room left to save. Download the deck as a file.', 'bad'); }
}
function keepDraft(now = false) {
  if (!owns || row || !base) return; clearTimeout(saveTimer); const id = get().id;
  const put = () => void drafts.put({ id, cid, n, base: base!, pending: outbox.length ? [...pending, { n: n + 1, ops: outbox }] : pending, role: get().role }).catch(() => {});
  if (now) put(); else saveTimer = setTimeout(put, 250);
}
export const hasUnsaved = () => !row && (outbox.length > 0 || pending.length > 0);
/** Wait until everything is stored, for example before a copy is made. */
export async function settled(ms = 8000) { flush(); const end = Date.now() + ms; while (hasUnsaved() && Date.now() < end) await new Promise((r) => setTimeout(r, 60)); return !hasUnsaved(); }

/* ---- connection ---- */
function connect(my: number) {
  if (my !== session) return; clearTimeout(retry); const id = get().id; let greeted = false;
  const w = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/decks/${id}/ws?cid=${cid}${link ? `&k=${encodeURIComponent(link)}` : ''}`); ws = w;
  w.onmessage = (e) => { if (my !== session || e.data === 'pong') return; const m = JSON.parse(e.data as string); if (m.t === 'hi' || m.t === 'reset') { greeted = true; tries = 0; } receive(m); };
  w.onclose = (e) => {
    if (my !== session || ws !== w) return; ws = null; clearInterval(beat);
    if (e.code === 4004) { set({ status: 'gone', problem: 'This deck was deleted.' }); void drafts.remove(id); return; }
    if (get().deck) set({ status: 'offline', people: [] });
    void lost(my, greeted);
  };
}
async function lost(my: number, greeted: boolean) {
  // was it the network, or are we not allowed in any more?
  if (!greeted && navigator.onLine) { try { if (link) await api('GET', `/open/${link}`); else await api('GET', `/decks/${get().id}`); } catch (e) { if (my !== session) return; if (e instanceof ApiError && [401, 403, 404].includes(e.status)) { set({ status: 'gone', problem: e.message }); return; } } }
  if (my !== session) return; if (!get().deck && tries > 1) set({ problem: 'Trying to reach the server…' });
  retry = setTimeout(() => connect(my), Math.min(15_000, 400 * 2 ** tries++) + Math.random() * 300);
}
function receive(m: any) {
  switch (m.t) {
    case 'hi': case 'reset': {
      base = m.deck; pending = pending.filter((p) => p.n > m.n); n = Math.max(n, m.n); if (m.t === 'reset') { undos = []; redos = []; }
      if (!canEdit(m.role)) { pending = []; outbox = []; }
      set({ role: m.role, people: m.people, comments: m.comments, live: m.live, votes: m.votes, questions: m.questions });
      show(view(), { status: pending.length || outbox.length ? 'saving' : 'saved', problem: '' });
      if (m.t === 'hi') { for (const p of pending) ws?.send(JSON.stringify({ t: 'ops', ...p })); clearInterval(beat); beat = setInterval(() => ws?.readyState === 1 && ws.send('ping'), 25_000); if (outbox.length) flush(); here(); }
      keepDraft(); return;
    }
    case 'ops': base = applyAll(base!, m.ops); show(view()); keepDraft(); return;
    case 'ok': case 'no': {
      const i = pending.findIndex((p) => p.n === m.n);
      if (i >= 0) { const [p] = pending.splice(i, 1); if (m.t === 'ok') base = applyAll(base!, p.ops); else show(view()); }
      if (m.t === 'no') toast(m.why, 'bad'); if (!pending.length && !outbox.length) set({ status: 'saved' }); keepDraft(); return;
    }
    case 'people': set({ people: m.people }); return;
    case 'cur': set({ people: get().people.map((p) => (p.cid === m.cid ? { ...p, slide: m.slide, sel: m.sel } : p)) }); return;
    case 'comments': set({ comments: m.comments }); return;
    case 'live': set({ live: m.live }); if (m.live && m.by && m.by !== cid) steered.forEach((f) => f(m.live)); return;
    case 'votes': set({ votes: m.votes }); return;
    case 'questions': set({ questions: m.questions }); return;
    case 'react': reactions.forEach((f) => f(m.e)); return;
  }
}
/** Send something that is not a change to the deck: a comment, a live step, a reaction. */
export function tell(m: object): boolean { if (ws?.readyState !== 1) { toast(row ? 'Log in and save this deck to your account to use this.' : 'You are offline. Try again when you are connected.', 'bad'); return false; } ws.send(JSON.stringify(m)); return true; }
export const quiet = (m: object) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
let hereTimer: ReturnType<typeof setTimeout> | undefined, lastHere = '';
const here = () => { clearTimeout(hereTimer); hereTimer = setTimeout(() => { const s = get(); if (s.people.length < 2 && !s.live) { lastHere = ''; return; } const k = `${s.slideId}|${s.sel}`; if (k !== lastHere) { lastHere = k; quiet({ t: 'cur', slide: s.slideId, sel: s.sel }); } }, 150); };
useDeck.subscribe((s, p) => { if (s.slideId !== p.slideId || s.sel !== p.sel || s.people.length !== p.people.length) here(); });

/** Open a deck. Returns a function that closes it. */
export function openDeck(id: string, key = ''): () => void {
  const my = ++session; base = null; pending = []; outbox = []; undos = []; redos = []; n = 0; cid = uid() + uid(); link = key; row = null; owns = false; tries = 0; lastHere = '';
  set({ id, deck: null, role: 'viewer', status: 'loading', problem: '', cid, slideId: '', sel: [], editing: null, people: [], comments: [], live: null, votes: {}, questions: [], canUndo: false, canRedo: false });
  void (async () => {
    if (local.isLocal(id)) {
      const d = await local.get(id); if (my !== session) return; if (!d) { set({ status: 'gone', problem: 'This deck is not in this browser.' }); return; }
      row = d; base = d.deck; set({ role: 'owner' }); show(d.deck, { status: 'saved' }); return;
    }
    // one tab per deck looks after the saved draft
    owns = await new Promise<boolean>((ok) => { if (!navigator.locks) return ok(true); void navigator.locks.request(`tejas-${id}`, { ifAvailable: true }, (l) => { ok(!!l); return l ? new Promise<void>((r) => { release = r; if (my !== session) r(); }) : undefined; }).catch(() => ok(false)); });
    const d = owns ? await drafts.get(id) : undefined; if (my !== session) return;
    if (d) { cid = d.cid; n = Math.max(d.n, ...d.pending.map((p) => p.n)); base = d.base; pending = d.pending; set({ role: d.role as Role, cid }); show(view(), { status: navigator.onLine ? 'saving' : 'offline' }); if (pending.length) toast('Found changes that were not saved yet. Sending them now.'); }
    connect(my);
  })();
  const wake = () => { if (my === session && !row && !ws && get().status !== 'gone') { tries = 0; connect(my); } };
  const leave = (e: BeforeUnloadEvent) => { if (outbox.length) flush(); keepDraft(true); if (hasUnsaved() && !owns) e.preventDefault(); };
  const hide = () => { if (document.visibilityState === 'hidden') { if (outbox.length) flush(); keepDraft(true); } else wake(); };
  const off = () => { if (my === session && !row && ws) { const w = ws; ws = null; w.close(); clearInterval(beat); set({ status: 'offline', people: [] }); retry = setTimeout(() => connect(my), 3000); } };
  addEventListener('online', wake); addEventListener('offline', off); addEventListener('beforeunload', leave); document.addEventListener('visibilitychange', hide);
  return () => {
    flush(); keepDraft(true); removeEventListener('online', wake); removeEventListener('offline', off); removeEventListener('beforeunload', leave); document.removeEventListener('visibilitychange', hide);
    if (my !== session) return; session++; clearTimeout(retry); clearInterval(beat); const w = ws; ws = null; if (w) setTimeout(() => w.close(), 400); release?.(); release = null;
  };
}

/* ---- small helpers used all over the editor ---- */
export const curSlide = (s: State = get()): Slide => s.deck!.slides.find((x) => x.id === s.slideId) ?? s.deck!.slides[0];
export const selected = (s: State = get()): Item[] => { const sl = curSlide(s); return sl.items.filter((x) => s.sel.includes(x.id)); };
export const go = (slideId: string) => set({ slideId, sel: [], editing: null });
export const select = (ids: string[]) => set({ sel: ids, editing: null });
export const edit = (id: string | null) => set(id ? { editing: id, sel: [id] } : { editing: null });
export const patchItems = (f: (it: Item) => Partial<Record<keyof Item, unknown>> | null, key?: string, items = selected()) => {
  const s = get().slideId; change(items.filter((x) => !x.lock).flatMap((it) => { const p = f(it); return p ? [{ o: 'i', s, id: it.id, p } as Op] : []; }), key && `${key}:${items.map((x) => x.id)}`);
};
export const patchSlide = (p: Partial<Record<keyof Slide, unknown>>, key?: string, id = get().slideId) => change([{ o: 's', id, p } as Op], key && `${key}:${id}`);
export function addItems(items: Item[], choose = true) { const s = get().slideId; change(items.map((it) => ({ o: 'i+', s, it }) as Op)); if (choose) select(items.map((x) => x.id)); }
export { apply };
