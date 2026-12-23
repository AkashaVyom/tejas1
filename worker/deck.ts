import { DurableObject } from 'cloudflare:workers';
import * as clean from '../shared/clean';
import { apply, type Op } from '../shared/ops';
import { canComment, canEdit, type Comment, type Cover, type Deck, type DeckProps, type LiveState, type Person, type Question, type Role, type Slide, type VersionRow, type Votes } from '../shared/types';
import { directory, Fail, token, type Env } from './util';

export interface Visitor { uid: string | null; name: string; role: Role; live?: boolean; link?: boolean }
interface Sock extends Visitor { cid: string; color: string; slide?: string; sel?: string[] }
const COLORS = ['#38BDF8', '#F472B6', '#34D399', '#FBBF24', '#A78BFA', '#FB7185', '#22D3EE', '#A3E635'];
const PART = 900_000, SLIDE_MAX = 1_500_000, MESSAGE_MAX = 4_000_000, FILES_MAX = 80_000_000, FILE_MAX = 8_000_000, AUTO = 20 * 60_000, DAY = 86_400_000;
const REACTIONS = ['👏', '❤️', '😂', '🎉', '👍', '🤔'];

/** One room per deck. It keeps the deck, puts everybody's changes in order and passes them on. */
export class DeckRoom extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;
  private doc: Deck | null = null;
  private live: LiveState | null = null;
  private pace = new Map<WebSocket, { n: number; at: number }>();
  private soon = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env); this.tables();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  private tables() {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS slides(id TEXT PRIMARY KEY, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS seen(cid TEXT PRIMARY KEY, n INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, type TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS parts(file TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(file, n));
      CREATE TABLE IF NOT EXISTS versions(id TEXT PRIMARY KEY, label TEXT NOT NULL, name TEXT NOT NULL, at INTEGER NOT NULL, auto INTEGER NOT NULL, count INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS vparts(version TEXT NOT NULL, n INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY(version, n));
      CREATE TABLE IF NOT EXISTS comments(id TEXT PRIMARY KEY, at INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS questions(id TEXT PRIMARY KEY, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS ups(q TEXT NOT NULL, voter TEXT NOT NULL, PRIMARY KEY(q, voter));
      CREATE TABLE IF NOT EXISTS votes(item TEXT NOT NULL, voter TEXT NOT NULL, opt INTEGER NOT NULL, PRIMARY KEY(item, voter));`);
  }
  private get(k: string): string | null { return (this.sql.exec<{ v: string }>('SELECT v FROM meta WHERE k=?', k).toArray()[0]?.v) ?? null; }
  private set(k: string, v: string | null) { if (v === null) this.sql.exec('DELETE FROM meta WHERE k=?', k); else this.sql.exec('INSERT OR REPLACE INTO meta VALUES(?,?)', k, v); }

  /* ---- the deck itself ---- */
  private load(): Deck {
    if (this.doc) return this.doc;
    const props = this.get('props'); if (!props) throw new Fail(404, 'This deck does not exist.');
    const all = new Map(this.sql.exec<{ id: string; json: string }>('SELECT id, json FROM slides').toArray().map((r) => [r.id, r.json]));
    const slides = (JSON.parse(this.get('order') ?? '[]') as string[]).flatMap((i) => (all.has(i) ? [JSON.parse(all.get(i)!) as Slide] : []));
    this.live = JSON.parse(this.get('live') ?? 'null') as LiveState | null;
    return (this.doc = { v: 2, ...(JSON.parse(props) as DeckProps), slides });
  }
  /** Writes only what changed. */
  private store(next: Deck, was: Deck | null) {
    const { slides, v: _v, ...props } = next; const old = new Map(was?.slides.map((s) => [s.id, s]));
    const changed = slides.filter((s) => old.get(s.id) !== s).map((s) => { const json = JSON.stringify(s); if (json.length > SLIDE_MAX) throw new Fail(413, 'This slide holds too much. Split it into two slides.'); if (json.includes('"data:image')) throw new Fail(400, 'Pictures have to be uploaded first.'); return [s.id, json] as const; });
    const p = JSON.stringify(props); if (p.length > 100_000) throw new Fail(413, 'That is too much for the deck settings.');
    this.ctx.storage.transactionSync(() => {
      for (const [i, j] of changed) this.sql.exec('INSERT OR REPLACE INTO slides VALUES(?,?)', i, j);
      const ids = new Set(slides.map((s) => s.id)); for (const s of was?.slides ?? []) if (!ids.has(s.id)) this.sql.exec('DELETE FROM slides WHERE id=?', s.id);
      const order = JSON.stringify(slides.map((s) => s.id));
      if (!was || order !== JSON.stringify(was.slides.map((s) => s.id))) this.set('order', order);
      if (!was || p !== JSON.stringify((({ slides: _s, v: _w, ...r }) => r)(was))) this.set('props', p);
    });
    this.doc = next;
  }
  private async later(ms: number) { const at = await this.ctx.storage.getAlarm(); if (!at || at > Date.now() + ms + 1000) await this.ctx.storage.setAlarm(Date.now() + ms); }
  private async report() {
    const d = this.load(), id = this.get('id')!, s = d.slides.find((x) => !x.hidden) ?? d.slides[0];
    const { notes: _n, anims: _a, ...rest } = s; const cover: Cover = { w: d.w, h: d.h, theme: d.theme, footer: d.footer, slide: { ...rest, anims: [] } }; const json = JSON.stringify(cover);
    await directory(this.env).touch(id, d.title, d.slides.length, json.length < 120_000 ? json : null, Number(this.get('updated') ?? Date.now()));
  }
  async create(id: string, deck: Deck) { this.tables(); this.set('id', id); this.set('updated', String(Date.now())); this.store(clean.deck(deck), null); this.set('versioned', String(Date.now())); await this.report(); }
  read(role: Role): Deck { const d = this.load(); return role === 'viewer' ? this.strip(d) : d; }
  /** Viewers and the audience never get the speaker notes. */
  private strip(d: Deck, live = false): Deck { return { ...d, slides: d.slides.filter((s) => !live || !s.hidden).map(({ notes: _n, ...s }) => s) }; }
  private publicOps(ops: Op[]): Op[] {
    return ops.map((o): Op => { if (o.o === 's+') { const { notes: _n, ...s } = o.s; return { ...o, s }; } if (o.o === 's' && 'notes' in o.p) { const { notes: _n, ...p } = o.p; return { ...o, p }; } return o; });
  }
  async change(ops: Op[], name: string, from?: WebSocket) {
    const was = this.load(); const next = ops.reduce(apply, was);
    if (next === was) return;
    if (next.slides.length > clean.MAX_SLIDES) throw new Fail(413, `A deck can have ${clean.MAX_SLIDES} slides at most.`);
    const now = Date.now(); if (now - Number(this.get('versioned') ?? 0) > AUTO) this.snapshot('Saved by itself', name, true);
    this.store(next, was); this.set('updated', String(now));
    const pub = JSON.stringify({ t: 'ops', ops: this.publicOps(ops) }), full = JSON.stringify({ t: 'ops', ops }), hiddenChanged = ops.some((o) => (o.o === 's' && 'hidden' in o.p) || (o.o === 's+' && o.s.hidden));
    for (const [w, a] of this.socks()) { if (w === from) continue; if (a.live && hiddenChanged) this.greet(w, a, 'reset'); else this.send(w, a.live || a.role === 'viewer' ? pub : full); }
    await this.later(4000);
  }

  /* ---- versions ---- */
  private snapshot(label: string, name: string, auto: boolean): string {
    const d = this.load(), id = token(12), json = JSON.stringify(d);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('INSERT INTO versions VALUES(?,?,?,?,?,?)', id, label, name, Date.now(), auto ? 1 : 0, d.slides.length);
      for (let n = 0; n * PART < json.length; n++) this.sql.exec('INSERT INTO vparts VALUES(?,?,?)', id, n, json.slice(n * PART, (n + 1) * PART));
      for (const old of this.sql.exec<{ id: string }>('SELECT id FROM versions WHERE auto=? ORDER BY at DESC LIMIT 100 OFFSET ?', auto ? 1 : 0, auto ? 25 : 60).toArray()) { this.sql.exec('DELETE FROM vparts WHERE version=?', old.id); this.sql.exec('DELETE FROM versions WHERE id=?', old.id); }
      this.set('versioned', String(Date.now()));
    });
    return id;
  }
  saveVersion(label: string, name: string) { return this.snapshot(label || 'Saved version', name, false); }
  versions(): VersionRow[] { return this.sql.exec<Record<string, SqlStorageValue>>('SELECT * FROM versions ORDER BY at DESC').toArray().map((r) => ({ id: r.id as string, label: r.label as string, name: r.name as string, at: r.at as number, auto: !!r.auto, count: r.count as number })); }
  version(id: string): Deck {
    const json = this.sql.exec<{ json: string }>('SELECT json FROM vparts WHERE version=? ORDER BY n', id).toArray().map((r) => r.json).join('');
    if (!json) throw new Fail(404, 'That version is gone.'); return clean.deck(JSON.parse(json));
  }
  async restore(id: string, name: string) {
    const d = this.version(id); this.snapshot('Before going back', name, false);
    this.store(d, this.load()); this.set('updated', String(Date.now()));
    for (const [w, a] of this.socks()) this.greet(w, a, 'reset');
    await this.later(1000);
  }

  /** Put a whole deck in place, for example after its pictures were uploaded. */
  async replace(deck: Deck, name: string, keep: boolean) {
    if (keep) this.snapshot('Before it was replaced', name, false);
    this.store(clean.deck(deck), this.load()); this.set('updated', String(Date.now())); for (const [w, a] of this.socks()) this.greet(w, a, 'reset'); await this.report();
  }

  /* ---- pictures ---- */
  putFile(type: string, data: ArrayBuffer): string {
    if (data.byteLength > FILE_MAX) throw new Fail(413, 'This picture is too big. 8 MB is the most.');
    const used = this.sql.exec<{ n: number | null }>('SELECT SUM(size) AS n FROM files').one().n ?? 0;
    if (used + data.byteLength > FILES_MAX) throw new Fail(413, 'This deck is full: 80 MB of pictures is the most.');
    const id = token(26);
    this.ctx.storage.transactionSync(() => { this.sql.exec('INSERT INTO files VALUES(?,?,?,?)', id, type, data.byteLength, Date.now()); for (let n = 0; n * PART < data.byteLength; n++) this.sql.exec('INSERT INTO parts VALUES(?,?,?)', id, n, data.slice(n * PART, (n + 1) * PART)); });
    return id;
  }
  getFile(id: string): { type: string; data: ArrayBuffer } | null {
    const f = this.sql.exec<{ type: string; size: number }>('SELECT type, size FROM files WHERE id=?', id).toArray()[0]; if (!f) return null;
    const out = new Uint8Array(f.size); let at = 0;
    for (const p of this.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM parts WHERE file=? ORDER BY n', id)) { out.set(new Uint8Array(p.data), at); at += p.data.byteLength; }
    return { type: f.type, data: out.buffer };
  }
  /** Pictures that no slide and no saved version uses any more. */
  private tidyFiles() {
    const old = this.sql.exec<{ id: string }>('SELECT id FROM files WHERE at<?', Date.now() - DAY).toArray(); if (!old.length) return;
    const text = [JSON.stringify(this.load()), ...this.sql.exec<{ json: string }>('SELECT json FROM vparts ORDER BY version, n').toArray().map((r) => r.json)].join('');
    for (const f of old) if (!text.includes(f.id)) { this.sql.exec('DELETE FROM parts WHERE file=?', f.id); this.sql.exec('DELETE FROM files WHERE id=?', f.id); }
  }

  async destroy() { for (const [w] of this.socks()) this.shut(w, 4004, 'This deck was deleted.'); for (const t of this.soon.values()) clearTimeout(t); this.doc = null; this.live = null; await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); }
  /** Close somebody's connection so that their rights are looked up again: a person, everybody from a link, or all. */
  kick(uid: string | null) { for (const [w, a] of this.socks()) if (uid === null || a.uid === uid || (uid === 'link' && a.link)) this.shut(w, 4003, 'Access changed'); }
  private shut(w: WebSocket, code: number, why: string) { try { w.close(code, why); } catch { /* already closed */ } }

  /* ---- connections ---- */
  private socks(): [WebSocket, Sock][] { return this.ctx.getWebSockets().flatMap((w) => { const a = w.deserializeAttachment() as Sock | null; return a && w.readyState === 1 ? [[w, a] as [WebSocket, Sock]] : []; }); }
  private send(w: WebSocket, m: string | object) { try { w.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch { /* it is closing */ } }
  private all(m: object, pick: (a: Sock) => boolean = () => true) { const s = JSON.stringify(m); for (const [w, a] of this.socks()) if (pick(a)) this.send(w, s); }
  private people(): Person[] { return this.socks().filter(([, a]) => !a.live).map(([, a]) => ({ cid: a.cid, name: a.name, color: a.color, role: a.role, slide: a.slide, sel: a.sel })); }
  private comments(): Comment[] { return this.sql.exec<{ json: string }>('SELECT json FROM comments ORDER BY at').toArray().map((r) => JSON.parse(r.json) as Comment); }
  private questions(): Question[] { return this.sql.exec<{ json: string }>('SELECT json FROM questions').toArray().map((r) => JSON.parse(r.json) as Question).sort((a, b) => b.votes - a.votes || a.at - b.at); }
  private votes(): Votes { const out: Votes = {}; for (const r of this.sql.exec<{ item: string; opt: number; n: number }>('SELECT item, opt, COUNT(*) AS n FROM votes GROUP BY item, opt')) (out[r.item] ??= [])[r.opt] = r.n; for (const k in out) out[k] = Array.from(out[k], (x) => x ?? 0); return out; }
  private liveNow(): LiveState | null { return this.live && { ...this.live, watching: this.socks().filter(([, a]) => a.live).length }; }

  private greet(w: WebSocket, a: Sock, t: 'hi' | 'reset' = 'hi') {
    const d = this.load(); const n = this.sql.exec<{ n: number }>('SELECT n FROM seen WHERE cid=?', a.cid).toArray()[0]?.n ?? 0;
    if (a.live) this.send(w, { t, deck: this.strip(d, true), live: this.liveNow(), votes: this.votes(), questions: this.questions() });
    else this.send(w, { t, n, deck: a.role === 'viewer' ? this.strip(d) : d, role: a.role, cid: a.cid, people: this.people(), comments: this.comments(), live: this.liveNow(), votes: this.votes(), questions: this.live ? this.questions() : [] });
  }
  async fetch(req: Request): Promise<Response> {
    const v = JSON.parse(decodeURIComponent(req.headers.get('x-visitor')!)) as Visitor; this.load();
    if (v.live && !this.live) return new Response('No live presentation', { status: 404 });
    if (this.ctx.getWebSockets().length > 1500) return new Response('This deck is full right now', { status: 503 });
    const asked = new URL(req.url).searchParams.get('cid') ?? ''; const cid = /^[\w-]{6,40}$/.test(asked) ? asked : token(12);
    const { 0: client, 1: server } = new WebSocketPair(); this.ctx.acceptWebSocket(server);
    const used = this.people().map((p) => p.color); const a: Sock = { ...v, cid, color: COLORS.find((c) => !used.includes(c)) ?? COLORS[cid.charCodeAt(0) % COLORS.length] };
    server.serializeAttachment(a); this.greet(server, a);
    if (a.live) this.soonAll('live'); else this.all({ t: 'people', people: this.people() }, (x) => !x.live);
    return new Response(null, { status: 101, webSocket: client });
  }
  /** Things that can change many times a second are sent a few times a second at most. */
  private soonAll(what: 'votes' | 'live' | 'questions') {
    if (this.soon.has(what)) return;
    this.soon.set(what, setTimeout(() => { this.soon.delete(what); this.all(what === 'votes' ? { t: 'votes', votes: this.votes() } : what === 'live' ? { t: 'live', live: this.liveNow() } : { t: 'questions', questions: this.questions() }); }, 200));
  }
  private tooFast(w: WebSocket, live: boolean) { const now = Date.now(), p = this.pace.get(w) ?? { n: 0, at: now }; if (now - p.at > 10_000) { p.n = 0; p.at = now; } p.n++; this.pace.set(w, p); return p.n > (live ? 40 : 400); }

  async webSocketMessage(w: WebSocket, raw: string | ArrayBuffer) {
    const a = w.deserializeAttachment() as Sock | null; if (!a || typeof raw !== 'string') return;
    let n: number | undefined;
    try {
      if (raw.length > (a.live ? 2000 : MESSAGE_MAX)) throw new Fail(413, 'That change is too big.');
      const m = JSON.parse(raw) as Record<string, unknown>; this.load();
      if (m.t === 'ops' && typeof m.n === 'number') n = m.n;
      if (this.tooFast(w, !!a.live)) { if (n !== undefined) return this.shut(w, 4008, 'Too fast'); return; }
      await this.handle(w, a, m, n);
    } catch (e) {
      const why = e instanceof clean.Bad ? e.message : /^\d{3}\|/.test((e as Error).message) ? (e as Error).message.slice(4) : 'That did not work.';
      if (!/^\d{3}\|/.test((e as Error).message) && !(e instanceof clean.Bad)) console.error(e);
      if (n !== undefined) this.sql.exec('INSERT OR REPLACE INTO seen VALUES(?,?,?)', a.cid, n, Date.now());
      this.send(w, { t: 'no', n, why });
    }
  }
  private async handle(w: WebSocket, a: Sock, m: Record<string, unknown>, n?: number) {
    const s = (k: string, max: number) => (typeof m[k] === 'string' ? (m[k] as string).trim().slice(0, max) : '');
    if (a.live) return this.audience(a, m, s);
    switch (m.t) {
      case 'ops': {
        if (n === undefined) return;
        if (!canEdit(a.role)) throw new Fail(403, 'You can look at this deck, but not change it.');
        const last = this.sql.exec<{ n: number }>('SELECT n FROM seen WHERE cid=?', a.cid).toArray()[0]?.n ?? 0;
        if (n > last) { const ops = (Array.isArray(m.ops) ? m.ops.slice(0, 2000) : []).map(clean.op); await this.change(ops, a.name, w); this.sql.exec('INSERT OR REPLACE INTO seen VALUES(?,?,?)', a.cid, n, Date.now()); }
        return this.send(w, { t: 'ok', n });
      }
      case 'cur': { a.slide = s('slide', 48); a.sel = Array.isArray(m.sel) ? m.sel.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 48)).slice(0, 20) : []; w.serializeAttachment(a); const msg = JSON.stringify({ t: 'cur', cid: a.cid, slide: a.slide, sel: a.sel }); for (const [o, b] of this.socks()) if (o !== w && !b.live) this.send(o, msg); return; }
      case 'comment': return this.comment(a, m, s);
      case 'live': return this.steer(a, m, s);
      case 'react': return this.react(m);
      case 'question': { if (!canEdit(a.role)) return; const id = s('id', 40); if (m.a === 'del') { this.sql.exec('DELETE FROM questions WHERE id=?', id); this.sql.exec('DELETE FROM ups WHERE q=?', id); } else { const q = this.questions().find((x) => x.id === id); if (q) this.sql.exec('UPDATE questions SET json=? WHERE id=?', JSON.stringify({ ...q, done: !q.done }), id); } return this.soonAll('questions'); }
      case 'clearvotes': { if (!canEdit(a.role)) return; this.sql.exec('DELETE FROM votes WHERE item=?', s('item', 48)); return this.soonAll('votes'); }
    }
  }
  private comment(a: Sock, m: Record<string, unknown>, s: (k: string, max: number) => string) {
    if (!canComment(a.role) || !a.uid) throw new Fail(403, 'You cannot comment on this deck.');
    const text = s('text', 4000), id = s('id', 40), c = this.comments().find((x) => x.id === id); const put = (x: Comment) => this.sql.exec('INSERT OR REPLACE INTO comments VALUES(?,?,?)', x.id, x.at, JSON.stringify(x));
    if (m.a === 'add' && text) { if (this.comments().length >= 1000) throw new Fail(413, 'This deck has 1000 comments. Delete some first.'); put({ id: token(12), slide: s('slide', 48), ...(m.item ? { item: s('item', 48) } : {}), by: a.uid, name: a.name, text, at: Date.now(), done: false, replies: [] }); }
    else if (m.a === 'reply' && c && text) put({ ...c, replies: [...c.replies, { id: token(8), by: a.uid, name: a.name, text, at: Date.now() }].slice(-100) });
    else if (m.a === 'done' && c) put({ ...c, done: !c.done });
    else if (m.a === 'del' && c) { if (c.by !== a.uid && a.role !== 'owner') throw new Fail(403, 'Only the person who wrote it or the owner can delete it.'); this.sql.exec('DELETE FROM comments WHERE id=?', id); }
    this.all({ t: 'comments', comments: this.comments() }, (x) => !x.live);
  }

  /* ---- presenting live ---- */
  private async steer(a: Sock, m: Record<string, unknown>, s: (k: string, max: number) => string) {
    if (!canEdit(a.role)) throw new Fail(403, 'Only people who can edit this deck can present it live.');
    if (m.a === 'start') {
      if (!this.live) { this.sql.exec('DELETE FROM questions'); this.sql.exec('DELETE FROM ups'); this.sql.exec('DELETE FROM votes'); this.live = { code: await directory(this.env).newCode(this.get('id')!), slide: s('slide', 48), step: 0, mask: '', since: Date.now(), watching: 0, allowQ: true }; this.all({ t: 'votes', votes: {} }); this.all({ t: 'questions', questions: [] }); }
    } else if (!this.live) return;
    else if (m.a === 'stop') return this.stopLive();
    else { if (m.slide !== undefined) this.live = { ...this.live, slide: s('slide', 48), step: Math.max(0, Math.min(500, Number(m.step) || 0)) }; if (m.mask !== undefined) this.live = { ...this.live, mask: m.mask === 'black' || m.mask === 'white' ? m.mask : '' }; if (typeof m.allowQ === 'boolean') this.live = { ...this.live, allowQ: m.allowQ }; }
    this.set('live', JSON.stringify(this.live)); this.all({ t: 'live', live: this.liveNow(), by: a.cid }); await this.later(DAY / 2);
  }
  private async stopLive() { this.live = null; this.set('live', null); this.all({ t: 'live', live: null }); for (const [w, x] of this.socks()) if (x.live) this.shut(w, 4001, 'The presentation has ended'); await directory(this.env).endCode(this.get('id')!); }
  private react(m: Record<string, unknown>) { if (this.live && REACTIONS.includes(String(m.e))) this.all({ t: 'react', e: m.e }); }
  private audience(a: Sock, m: Record<string, unknown>, s: (k: string, max: number) => string) {
    if (!this.live) return;
    if (m.t === 'react') return this.react(m);
    if (m.t === 'vote') {
      const item = s('item', 48), opt = Number(m.opt), it = this.load().slides.flatMap((x) => x.items).find((x) => x.id === item && x.poll);
      if (!it || !Number.isInteger(opt) || opt < 0 || opt >= it.poll!.opts.length) return;
      this.sql.exec('INSERT OR REPLACE INTO votes VALUES(?,?,?)', item, a.cid, opt); return this.soonAll('votes');
    }
    if (m.t === 'ask' && this.live.allowQ) { const text = s('text', 400); if (!text || this.questions().length >= 300) return; const id = token(10); this.sql.exec('INSERT INTO questions VALUES(?,?)', id, JSON.stringify({ id, name: s('name', 40), text, votes: 0, done: false, at: Date.now() } satisfies Question)); return this.soonAll('questions'); }
    if (m.t === 'up') { const q = this.questions().find((x) => x.id === m.id); if (!q || this.sql.exec('SELECT 1 FROM ups WHERE q=? AND voter=?', q.id, a.cid).toArray().length) return; this.sql.exec('INSERT INTO ups VALUES(?,?)', q.id, a.cid); this.sql.exec('UPDATE questions SET json=? WHERE id=?', JSON.stringify({ ...q, votes: q.votes + 1 }), q.id); return this.soonAll('questions'); }
  }

  webSocketClose(w: WebSocket) { this.left(w); }
  webSocketError(w: WebSocket) { this.left(w); }
  private left(w: WebSocket) { const a = w.deserializeAttachment() as Sock | null; this.pace.delete(w); this.shut(w, 1000, ''); if (!this.get('id')) return; if (a?.live) this.soonAll('live'); else this.all({ t: 'people', people: this.people().filter((p) => p.cid !== a?.cid) }, (x) => !x.live); }

  async alarm() {
    if (!this.get('id')) return; this.load(); await this.report();
    const now = Date.now(); if (this.live && now - this.live.since > DAY / 2 - 60_000) await this.stopLive();
    if (now - Number(this.get('tidied') ?? 0) > DAY) { this.set('tidied', String(now)); this.sql.exec('DELETE FROM seen WHERE at<?', now - 60 * DAY); this.tidyFiles(); }
    if (this.live) await this.later(DAY / 2);
  }
}
